use base64::{engine::general_purpose::STANDARD, Engine};
use image::ImageEncoder;
use lopdf::{content::{Content, Operation}, dictionary, Document, Object, Stream};
use serde::Deserialize;
use std::{env, fs, path::{Path, PathBuf}};
use serde::Serialize;

mod system_fonts;

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
enum Edit {
    Text { page: u32, x: f64, y: f64, text: String, size: f64, color: String, bold: bool, italic: bool, underline: bool, link: String,
        #[serde(default, rename = "fontFamily")] font_family: Option<String>,
        #[serde(default, rename = "sourceText")] source_text: Option<String>,
        #[serde(default, rename = "sourceOccurrence")] source_occurrence: Option<usize> },
    ReplaceText { page: u32, original: String, text: String, occurrence: usize },
    Image { page: u32, x: f64, y: f64, width: f64, height: f64, data: String },
    Cover { page: u32, x: f64, y: f64, width: f64, height: f64 },
}

fn rgb(hex: &str) -> (f64, f64, f64) {
    let h = hex.trim_start_matches('#');
    if h.len() != 6 { return (0.0, 0.0, 0.0) }
    let n = u32::from_str_radix(h, 16).unwrap_or(0);
    (((n >> 16) & 255) as f64 / 255.0, ((n >> 8) & 255) as f64 / 255.0, (n & 255) as f64 / 255.0)
}

fn n(v: f64) -> Object { Object::Real(v as f32) }

fn page_size(doc: &Document, page_id: lopdf::ObjectId) -> Result<(f64, f64, f64, f64), String> {
    let mut id = page_id;
    loop {
        let dict = doc.get_dictionary(id).map_err(|e| e.to_string())?;
        if let Ok(bounds) = dict.get(b"MediaBox").and_then(Object::as_array) {
            if bounds.len() == 4 {
                let values: Result<Vec<f64>, _> = bounds.iter().map(|v| match v { Object::Integer(i) => Ok(*i as f64), Object::Real(f) => Ok(*f as f64), _ => Err("Invalid MediaBox") }).collect();
                let b = values.map_err(str::to_owned)?;
                return Ok((b[0], b[1], b[2] - b[0], b[3] - b[1]));
            }
        }
        id = dict.get(b"Parent").and_then(Object::as_reference).map_err(|_| "Missing MediaBox".to_string())?;
    }
}

fn add_resource(doc: &mut Document, page_id: lopdf::ObjectId, category: &[u8], name: &[u8], value: Object) -> Result<(), String> {
    // Put a fresh resource dictionary on the page, preserving inherited resources.
    let mut chain = vec![];
    let mut id = page_id;
    loop {
        let dict = doc.get_dictionary(id).map_err(|e| e.to_string())?;
        if let Ok(resources) = dict.get(b"Resources") {
            let resources = match resources { Object::Reference(r) => doc.get_dictionary(*r).map_err(|e| e.to_string())?.clone(), Object::Dictionary(d) => d.clone(), _ => lopdf::Dictionary::new() };
            chain.push(resources);
            break;
        }
        match dict.get(b"Parent").and_then(Object::as_reference) { Ok(parent) => id = parent, Err(_) => break }
    }
    let mut resources = chain.pop().unwrap_or_default();
    let mut group = match resources.get(category) {
        Ok(Object::Reference(r)) => doc.get_dictionary(*r).map_err(|e| e.to_string())?.clone(),
        Ok(Object::Dictionary(d)) => d.clone(),
        _ => lopdf::Dictionary::new(),
    };
    group.set(name, value);
    resources.set(category, Object::Dictionary(group));
    doc.get_object_mut(page_id).map_err(|e| e.to_string())?.as_dict_mut().map_err(|e| e.to_string())?.set("Resources", resources);
    Ok(())
}

fn familiar_font(family: Option<&str>, bold: bool, italic: bool) -> &'static str {
    let family = family.unwrap_or("").to_ascii_lowercase();
    let base = if family.contains("courier") || family.contains("mono") { "Courier" }
        else if family.contains("times") || (family.contains("serif") && !family.contains("sans")) { "Times" }
        else { "Helvetica" };
    match (base, bold, italic) {
        ("Courier", true, true) => "Courier-BoldOblique", ("Courier", true, false) => "Courier-Bold",
        ("Courier", false, true) => "Courier-Oblique", ("Courier", false, false) => "Courier",
        ("Times", true, true) => "Times-BoldItalic", ("Times", true, false) => "Times-Bold",
        ("Times", false, true) => "Times-Italic", ("Times", false, false) => "Times-Roman",
        (_, true, true) => "Helvetica-BoldOblique", (_, true, false) => "Helvetica-Bold",
        (_, false, true) => "Helvetica-Oblique", _ => "Helvetica",
    }
}

// For ordinary single-byte fonts, the existing PDF font resource can be reused.
// Embedded subsets and CID fonts may not contain glyphs for the new text, so we avoid them.
fn nearby_pdf_font(doc: &Document, page_id: lopdf::ObjectId, source: &str, occurrence: usize) -> Option<Vec<u8>> {
    if !source.is_ascii() { return None; }
    let content = doc.get_and_decode_page_content(page_id).ok()?;
    let mut active_font = None;
    let mut matches = 0;
    let mut found = false;
    for operation in content.operations {
        if operation.operator == "Tf" {
            active_font = operation.operands.first().and_then(|value| value.as_name().ok()).map(|name| name.to_vec());
        } else if matches!(operation.operator.as_str(), "Tj" | "'" | "\"") {
            if let Some(Object::String(bytes, _)) = operation.operands.last() {
                if bytes == source.as_bytes() {
                    if matches == occurrence { found = true; break; }
                    matches += 1;
                }
            }
        }
    }
    if !found { return None; }
    let name = active_font?;
    let mut id = page_id;
    let resources = loop {
        let page = doc.get_dictionary(id).ok()?;
        if let Ok(resources) = page.get(b"Resources") {
            break match resources { Object::Reference(ref_id) => doc.get_dictionary(*ref_id).ok()?.clone(), Object::Dictionary(dict) => dict.clone(), _ => return None };
        }
        id = page.get(b"Parent").ok()?.as_reference().ok()?;
    };
    let fonts = match resources.get(b"Font").ok()? { Object::Reference(ref_id) => doc.get_dictionary(*ref_id).ok()?.clone(), Object::Dictionary(dict) => dict.clone(), _ => return None };
    let font = match fonts.get(&name).ok()? { Object::Reference(ref_id) => doc.get_dictionary(*ref_id).ok()?.clone(), Object::Dictionary(dict) => dict.clone(), _ => return None };
    let subtype = font.get(b"Subtype").ok()?.as_name().ok()?;
    if subtype != b"Type1" && subtype != b"TrueType" { return None; }
    let base = font.get(b"BaseFont").ok()?.as_name().ok()?;
    if base.contains(&b'+') { return None; }
    if let Ok(encoding) = font.get(b"Encoding") {
        let name = encoding.as_name().ok()?;
        if name != b"WinAnsiEncoding" && name != b"StandardEncoding" { return None; }
    }
    Some(name)
}

fn replace_existing_text(doc: &mut Document, page: u32, original: &str, replacement: &str, occurrence: usize) -> Result<(), String> {
    if !original.is_ascii() || !replacement.is_ascii() {
        return Err("Bu PDF yazı tipiyle yalnızca ASCII metin doğrudan değiştirilebilir. Türkçe karakterler için gömülü yazı tipi desteği gerekiyor.".into());
    }
    let page_id = *doc.get_pages().get(&page).ok_or("Sayfa bulunamadı")?;
    let mut content = doc.get_and_decode_page_content(page_id).map_err(|e| e.to_string())?;
    let mut matches = 0;
    let mut found = false;
    for op in &mut content.operations {
        if !matches!(op.operator.as_str(), "Tj" | "'" | "\"") { continue; }
        if let Some(Object::String(bytes, _format)) = op.operands.last_mut() {
            if bytes == original.as_bytes() {
                if matches == occurrence {
                    *bytes = replacement.as_bytes().to_vec();
                    found = true;
                    break;
                }
                matches += 1;
            }
        }
    }
    if !found { return Err("Seçilen metin PDF içeriğinde doğrudan değiştirilemedi. Bu yazı parçalara ayrılmış veya özel kodlanmış olabilir.".into()); }
    doc.change_page_content(page_id, content.encode().map_err(|e| e.to_string())?).map_err(|e| e.to_string())
}

fn apply_edit(doc: &mut Document, edit: Edit) -> Result<(), String> {
    if let Edit::ReplaceText { page, original, text, occurrence } = &edit {
        return replace_existing_text(doc, *page, original, text, *occurrence);
    }
    let page_number = match &edit { Edit::Text { page, .. } | Edit::Image { page, .. } | Edit::Cover { page, .. } => *page, Edit::ReplaceText { .. } => unreachable!() };
    let page_id = *doc.get_pages().get(&page_number).ok_or("Page not found")?;
    let (left, bottom, pw, ph) = page_size(doc, page_id)?;
    let mut ops = vec![];
    match edit {
        Edit::Text { x, y, text, size, color, bold, italic, underline, link, font_family, source_text, source_occurrence, .. } => {
            let inherited = if !bold && !italic {
                source_text.as_deref().and_then(|source| nearby_pdf_font(doc, page_id, source, source_occurrence.unwrap_or(0)))
            } else { None };
            let font_name = if let Some(name) = inherited { name } else {
                let font = familiar_font(font_family.as_deref(), bold, italic);
                let font_id = doc.add_object(dictionary! { "Type" => "Font", "Subtype" => "Type1", "BaseFont" => font, "Encoding" => "WinAnsiEncoding" });
                let name = format!("EkoFont{}", font_id.0).into_bytes();
                add_resource(doc, page_id, b"Font", &name, Object::Reference(font_id))?;
                name
            };
            let (r,g,b) = rgb(&color);
            let px = left + x * pw;
            let py = bottom + (1.0 - y) * ph - size;
            ops.extend([
                Operation::new("q", vec![]), Operation::new("rg", vec![n(r), n(g), n(b)]),
                Operation::new("BT", vec![]), Operation::new("Tf", vec![Object::Name(font_name), n(size)]),
                Operation::new("Td", vec![n(px), n(py)]),
            ]);
            let mut underline_ops = vec![];
            for (line_number, line) in text.split('\n').enumerate() {
                if line_number > 0 { ops.push(Operation::new("Td", vec![n(0.0), n(-size * 1.25)])); }
                ops.push(Operation::new("Tj", vec![Object::string_literal(line)]));
                if underline && !line.is_empty() {
                    let line_width = (line.chars().count() as f64 * size * 0.52).min(pw - x * pw);
                    let y_line = py - line_number as f64 * size * 1.25 - size * 0.13;
                    underline_ops.extend([Operation::new("m", vec![n(px), n(y_line)]), Operation::new("l", vec![n(px + line_width), n(y_line)]), Operation::new("S", vec![])]);
                }
            }
            ops.push(Operation::new("ET", vec![]));
            ops.extend(underline_ops);
            ops.push(Operation::new("Q", vec![]));
            if !link.trim().is_empty() {
                if !(link.starts_with("https://") || link.starts_with("http://")) { return Err("Bağlantı http:// veya https:// ile başlamalı".into()); }
                let rect = vec![n(px), n(py - size * (text.lines().count().saturating_sub(1)) as f64 * 1.25 - 2.0), n((px + text.lines().map(|line| line.chars().count()).max().unwrap_or(0) as f64 * size * 0.6).min(left + pw)), n(py + size)];
                let action = dictionary! { "S" => "URI", "URI" => Object::string_literal(link) };
                let annotation = doc.add_object(dictionary! { "Type" => "Annot", "Subtype" => "Link", "Rect" => Object::Array(rect), "Border" => Object::Array(vec![0.into(), 0.into(), 0.into()]), "A" => action });
                let existing = doc.get_dictionary(page_id).map_err(|e| e.to_string())?.get(b"Annots").ok().cloned();
                let mut annotations = match existing {
                    Some(Object::Array(items)) => items,
                    Some(Object::Reference(id)) => doc.get_object(id).map_err(|e| e.to_string())?.as_array().map_err(|e| e.to_string())?.clone(),
                    _ => vec![],
                };
                annotations.push(Object::Reference(annotation));
                doc.get_object_mut(page_id).map_err(|e| e.to_string())?.as_dict_mut().map_err(|e| e.to_string())?.set("Annots", Object::Array(annotations));
            }
        }
        Edit::ReplaceText { .. } => unreachable!(),
        Edit::Cover { x, y, width, height, .. } => {
            ops.extend([
                Operation::new("q", vec![]), Operation::new("rg", vec![n(1.0), n(1.0), n(1.0)]),
                Operation::new("re", vec![n(left + x * pw), n(bottom + (1.0 - y - height) * ph), n(width * pw), n(height * ph)]),
                Operation::new("f", vec![]), Operation::new("Q", vec![])
            ]);
        }
        Edit::Image { x, y, width, height, data, .. } => {
            let bytes = STANDARD.decode(data).map_err(|e| e.to_string())?;
            let img = image::load_from_memory(&bytes).map_err(|e| e.to_string())?.to_rgb8();
            let (iw, ih) = img.dimensions();
            let mut jpeg = vec![];
            image::codecs::jpeg::JpegEncoder::new_with_quality(&mut jpeg, 90)
                .write_image(&img, iw, ih, image::ExtendedColorType::Rgb8).map_err(|e| e.to_string())?;
            let stream = Stream::new(dictionary! {
                "Type" => "XObject", "Subtype" => "Image", "Width" => iw as i64, "Height" => ih as i64,
                "ColorSpace" => "DeviceRGB", "BitsPerComponent" => 8, "Filter" => "DCTDecode"
            }, jpeg);
            let image_id = doc.add_object(stream);
            let name = format!("EkoImage{}", image_id.0);
            add_resource(doc, page_id, b"XObject", name.as_bytes(), Object::Reference(image_id))?;
            ops.extend([
                Operation::new("q", vec![]),
                Operation::new("cm", vec![n(width * pw), n(0.0), n(0.0), n(height * ph), n(left + x * pw), n(bottom + (1.0 - y - height) * ph)]),
                Operation::new("Do", vec![Object::Name(name.into_bytes())]), Operation::new("Q", vec![])
            ]);
        }
    }
    let content = Content { operations: ops }.encode().map_err(|e| e.to_string())?;
    doc.add_page_contents(page_id, content).map_err(|e| e.to_string())?;
    Ok(())
}

/// Installed copy of a font a PDF names, so edits in subset fonts keep their typeface.
#[tauri::command(async)]
fn system_font(name: String) -> Option<String> {
    system_fonts::find(&name).map(|bytes| STANDARD.encode(bytes))
}

/// Names of the installed fonts, for choosing the font of new text.
#[tauri::command(async)]
fn system_fonts() -> Vec<String> {
    system_fonts::list()
}

#[tauri::command]
fn read_pdf(path: String) -> Result<String, String> {
    let bytes = fs::read(path).map_err(|e| e.to_string())?;
    Document::load_mem(&bytes).map_err(|e| e.to_string())?;
    Ok(STANDARD.encode(bytes))
}

#[derive(Serialize)]
struct SaveResult {
    path: String,
    before_bytes: usize,
    after_bytes: u64,
}

#[tauri::command]
fn default_save_directory() -> String {
    if let Ok(folder) = env::var("EKO_PDF_OUTPUT_DIR") {
        if Path::new(&folder).is_dir() { return folder; }
    }
    let home = env::var("USERPROFILE").or_else(|_| env::var("HOME")).unwrap_or_default();
    let desktop = Path::new(&home).join("Desktop");
    if desktop.is_dir() { return desktop.to_string_lossy().into_owned(); }
    env::current_dir().unwrap_or_else(|_| PathBuf::from(".")).to_string_lossy().into_owned()
}

fn compress_images(doc: &mut Document) {
    for object in doc.objects.values_mut() {
        let Object::Stream(stream) = object else { continue };
        let is_rgb_jpeg = stream.dict.get(b"Subtype").and_then(Object::as_name).ok() == Some(b"Image".as_slice())
            && stream.dict.get(b"Filter").and_then(Object::as_name).ok() == Some(b"DCTDecode".as_slice())
            && stream.dict.get(b"ColorSpace").and_then(Object::as_name).ok() == Some(b"DeviceRGB".as_slice())
            && stream.dict.get(b"SMask").is_err()
            && stream.dict.get(b"Mask").is_err();
        if !is_rgb_jpeg { continue; }
        let Ok(decoded) = image::load_from_memory(&stream.content) else { continue };
        let original_width = decoded.width();
        let original_height = decoded.height();
        let resized = if original_width > 1600 || original_height > 1600 {
            decoded.resize(1600, 1600, image::imageops::FilterType::Lanczos3)
        } else { decoded };
        let rgb = resized.to_rgb8();
        let (width, height) = rgb.dimensions();
        let mut jpeg = Vec::new();
        if image::codecs::jpeg::JpegEncoder::new_with_quality(&mut jpeg, 68)
            .write_image(&rgb, width, height, image::ExtendedColorType::Rgb8).is_ok()
            && jpeg.len() < stream.content.len() {
            stream.content = jpeg;
            stream.dict.set("Length", stream.content.len() as i64);
            stream.dict.set("Width", width as i64);
            stream.dict.set("Height", height as i64);
        }
    }
}

fn validate_save_target(directory: &Path, filename: &str) -> Result<PathBuf, String> {
    if !directory.is_dir() { return Err("Kayıt klasörü bulunamadı".into()); }
    if filename == ".pdf" || filename.contains('/') || filename.contains('\\') || Path::new(filename).file_name().and_then(|name| name.to_str()) != Some(filename)
        || !filename.to_ascii_lowercase().ends_with(".pdf") {
        return Err("Dosya adı .pdf ile bitmeli ve klasör yolu içermemeli".into());
    }
    Ok(directory.join(filename))
}

fn suggested_filename(directory: &Path, filename: &str) -> Result<String, String> {
    let stem = &filename[..filename.len() - 4];
    for suffix in 2..10_000 {
        let candidate = format!("{stem}-{suffix}.pdf");
        if !directory.join(&candidate).exists() { return Ok(candidate); }
    }
    Err("Kayıt için uygun dosya adı bulunamadı".into())
}

#[derive(Serialize)]
struct SaveTarget {
    path: String,
    exists: bool,
    suggested_filename: String,
}

#[tauri::command]
fn check_save_target(directory: String, filename: String) -> Result<SaveTarget, String> {
    let target = validate_save_target(Path::new(&directory), &filename)?;
    let exists = target.exists();
    let suggested_filename = if exists { suggested_filename(Path::new(&directory), &filename)? } else { filename };
    Ok(SaveTarget { path: target.to_string_lossy().into_owned(), exists, suggested_filename })
}

#[tauri::command]
fn save_pdf(source: String, directory: String, filename: String, edits: Vec<Edit>, deleted_pages: Vec<u32>, compress: bool) -> Result<SaveResult, String> {
    let bytes = STANDARD.decode(source).map_err(|e| e.to_string())?;
    let before_bytes = bytes.len();
    let unchanged = edits.is_empty() && deleted_pages.is_empty();
    let mut doc = Document::load_mem(&bytes).map_err(|e| e.to_string())?;
    for edit in edits { apply_edit(&mut doc, edit)?; }
    if !deleted_pages.is_empty() {
        if deleted_pages.len() >= doc.get_pages().len() { return Err("Cannot delete every page".into()); }
        doc.delete_pages(&deleted_pages);
        doc.prune_objects();
    }
    if compress {
        compress_images(&mut doc);
        doc.prune_objects();
        doc.compress();
    }
    let dest = validate_save_target(Path::new(&directory), &filename)?;
    if dest.exists() { return Err(format!("Bu dosya zaten var: {}. Başka bir ad seçin; mevcut PDF korunur.", dest.display())); }
    let temporary = dest.with_extension("eko-pdf.tmp");
    doc.save(&temporary).map_err(|e| e.to_string())?;
    let result = (|| {
        let mut after_bytes = fs::metadata(&temporary).map_err(|e| e.to_string())?.len();
        if compress && unchanged && after_bytes >= before_bytes as u64 {
            fs::write(&temporary, &bytes).map_err(|e| e.to_string())?;
            after_bytes = before_bytes as u64;
        }
        // A hard link creates the final name only if it does not already exist.
        fs::hard_link(&temporary, &dest).map_err(|e| format!("Dosya kaydedilemedi (aynı ad kullanılıyor olabilir): {e}"))?;
        let _ = fs::remove_file(&temporary);
        Ok(SaveResult { path: dest.to_string_lossy().into_owned(), before_bytes, after_bytes })
    })();
    if result.is_err() { let _ = fs::remove_file(&temporary); }
    result
}

/// Microsoft Store packages are built with EKO_PDF_STORE set. The Store updates
/// those installs itself, so they must not download or install updates on their own.
const STORE_BUILD: bool = option_env!("EKO_PDF_STORE").is_some();

/// Whether this copy may offer the user an in-app update (installs from the website).
#[tauri::command]
fn can_self_update() -> bool { !STORE_BUILD }

pub fn run() {
    let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init());
    if !STORE_BUILD { builder = builder.plugin(tauri_plugin_updater::Builder::new().build()) }
    builder
        .invoke_handler(tauri::generate_handler![read_pdf, save_pdf, system_font, system_fonts, check_save_target, default_save_directory, can_self_update])
        .run(tauri::generate_context!())
        .expect("EKO PDF could not start");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn new_text_reuses_the_nearby_pdf_font_and_selected_size() {
        let mut doc = Document::load("../fixtures/sample.pdf").expect("fixture PDF");
        let page_id = *doc.get_pages().get(&1).expect("first page");
        assert_eq!(nearby_pdf_font(&doc, page_id, "EKO PDF Test", 0), Some(b"F1".to_vec()));
        apply_edit(&mut doc, Edit::Text {
            page: 1, x: 0.2, y: 0.2, text: "Ek metin".into(), size: 24.0,
            color: "#142236".into(), bold: false, italic: false, underline: false, link: "".into(),
            font_family: Some("Helvetica".into()), source_text: Some("EKO PDF Test".into()), source_occurrence: Some(0),
        }).expect("add text");
        let content = doc.get_and_decode_page_content(page_id).expect("page content");
        let font_operations: Vec<_> = content.operations.iter().filter(|op| op.operator == "Tf").collect();
        let appended = font_operations.last().expect("new font selection");
        assert_eq!(appended.operands[0].as_name().unwrap(), b"F1");
        let size = match &appended.operands[1] {
            Object::Integer(value) => *value as f64,
            Object::Real(value) => *value as f64,
            other => panic!("unexpected font size: {other:?}"),
        };
        assert!((size - 24.0).abs() < 0.01);
    }
}
