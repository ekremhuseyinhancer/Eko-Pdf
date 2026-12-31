//! Finds installed fonts by the PostScript or full name a PDF uses, so text edited in
//! an embedded subset font can still be written with the same typeface.

use std::{collections::HashMap, env, fs::File, io::{Read, Seek, SeekFrom}, path::{Path, PathBuf}, sync::OnceLock};

type FontIndex = HashMap<String, (PathBuf, u32)>;

/// Lowercase letters and digits only: "ABCDEF+Arial-BoldMT" -> "arialboldmt".
pub fn normalize(name: &str) -> String {
    let name = match name.split_once('+') { Some((prefix, rest)) if prefix.len() == 6 && prefix.chars().all(|c| c.is_ascii_uppercase()) => rest, _ => name };
    name.chars().filter(|c| c.is_ascii_alphanumeric()).flat_map(char::to_lowercase).collect()
}

fn font_directories() -> Vec<PathBuf> {
    let home = env::var("HOME").or_else(|_| env::var("USERPROFILE")).map(PathBuf::from).ok();
    let mut dirs = vec![];
    if cfg!(target_os = "macos") {
        dirs.extend(["/System/Library/Fonts", "/Library/Fonts", "/System/Library/AssetsV2/com_apple_MobileAsset_Font7"].map(PathBuf::from));
        if let Some(home) = &home { dirs.push(home.join("Library/Fonts")); }
    } else if cfg!(target_os = "windows") {
        dirs.push(PathBuf::from(env::var("WINDIR").unwrap_or_else(|_| "C:\\Windows".into())).join("Fonts"));
        if let Ok(local) = env::var("LOCALAPPDATA") { dirs.push(PathBuf::from(local).join("Microsoft\\Windows\\Fonts")); }
    } else {
        dirs.extend(["/usr/share/fonts", "/usr/local/share/fonts"].map(PathBuf::from));
        if let Some(home) = &home { dirs.push(home.join(".local/share/fonts")); dirs.push(home.join(".fonts")); }
    }
    dirs
}

fn read_at(file: &mut File, offset: u64, length: usize) -> Option<Vec<u8>> {
    let mut buffer = vec![0; length];
    file.seek(SeekFrom::Start(offset)).ok()?;
    file.read_exact(&mut buffer).ok()?;
    Some(buffer)
}
fn u16_at(data: &[u8], at: usize) -> Option<u16> { Some(u16::from_be_bytes(data.get(at..at + 2)?.try_into().ok()?)) }
fn u32_at(data: &[u8], at: usize) -> Option<u32> { Some(u32::from_be_bytes(data.get(at..at + 4)?.try_into().ok()?)) }

/// Offsets of the faces in a font file (one for .ttf/.otf, several for .ttc).
fn face_offsets(file: &mut File) -> Option<Vec<u32>> {
    let header = read_at(file, 0, 12)?;
    if &header[0..4] != b"ttcf" { return Some(vec![0]); }
    let count = u32_at(&header, 8)?.min(256) as usize;
    let offsets = read_at(file, 12, count * 4)?;
    (0..count).map(|i| u32_at(&offsets, i * 4)).collect()
}

/// PostScript (6) and full (4) names of the face at `offset`, normalized.
fn face_names(file: &mut File, offset: u32) -> Option<Vec<String>> {
    Some(face_name_records(file, offset)?.into_iter().map(|(_, key, _)| key).fold(vec![], |mut names, key| {
        if !names.contains(&key) { names.push(key); }
        names
    }))
}

/// (name id, normalized, as written) for the full (4) and PostScript (6) names of the face at `offset`.
fn face_name_records(file: &mut File, offset: u32) -> Option<Vec<(u16, String, String)>> {
    let header = read_at(file, offset as u64, 12)?;
    let tables = u16_at(&header, 4)? as usize;
    let records = read_at(file, offset as u64 + 12, tables * 16)?;
    let (name_offset, name_length) = (0..tables).find_map(|i| {
        (&records[i * 16..i * 16 + 4] == b"name").then(|| Some((u32_at(&records, i * 16 + 8)?, u32_at(&records, i * 16 + 12)?)))?
    })?;
    let table = read_at(file, name_offset as u64, name_length.min(1 << 20) as usize)?;
    let count = u16_at(&table, 2)? as usize;
    let strings = u16_at(&table, 4)? as usize;
    let mut names = vec![];
    for i in 0..count {
        let record = 6 + i * 12;
        let platform = u16_at(&table, record)?;
        let name_id = u16_at(&table, record + 6)?;
        if name_id != 4 && name_id != 6 { continue; }
        let length = u16_at(&table, record + 8)? as usize;
        let start = strings + u16_at(&table, record + 10)? as usize;
        let Some(bytes) = table.get(start..start + length) else { continue };
        let value = if platform == 3 || platform == 0 {
            String::from_utf16_lossy(&bytes.chunks_exact(2).map(|pair| u16::from_be_bytes([pair[0], pair[1]])).collect::<Vec<_>>())
        } else { bytes.iter().map(|&b| b as char).collect() };
        let key = normalize(&value);
        if !key.is_empty() { names.push((name_id, key, value.trim().to_string())); }
    }
    Some(names)
}

struct Fonts { index: FontIndex, names: Vec<String> }

fn scan(directory: &Path, fonts: &mut Fonts, depth: usize) {
    let Ok(entries) = std::fs::read_dir(directory) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() { if depth < 6 { scan(&path, fonts, depth + 1); } continue; }
        let extension = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
        if !matches!(extension.as_str(), "ttf" | "otf" | "ttc") { continue; }
        let Ok(mut file) = File::open(&path) else { continue };
        for (face, offset) in face_offsets(&mut file).unwrap_or_default().into_iter().enumerate() {
            let records = face_name_records(&mut file, offset).unwrap_or_default();
            // The full name is what people know a font by ("Arial Bold"); hidden system faces start with '.'.
            if let Some((_, _, full)) = records.iter().find(|(id, _, value)| *id == 4 && !value.starts_with('.') && value.is_ascii()) {
                fonts.names.push(full.clone());
            }
            for (_, name, _) in records {
                fonts.index.entry(name).or_insert_with(|| (path.clone(), face as u32));
            }
        }
    }
}

fn fonts() -> &'static Fonts {
    static FONTS: OnceLock<Fonts> = OnceLock::new();
    FONTS.get_or_init(|| {
        let mut fonts = Fonts { index: FontIndex::new(), names: vec![] };
        for directory in font_directories() { scan(&directory, &mut fonts, 0); }
        fonts.names.sort_by_key(|name| name.to_lowercase());
        fonts.names.dedup();
        fonts
    })
}
fn index() -> &'static FontIndex { &fonts().index }

/// Full names of the installed fonts, sorted, for the font menu of new text.
pub fn list() -> Vec<String> { fonts().names.clone() }

/// Copies one face of a font collection into a standalone sfnt file that PDF libraries can embed.
fn extract_face(data: &[u8], face: u32) -> Option<Vec<u8>> {
    let offset = if &data.get(0..4)? == b"ttcf" { u32_at(data, 12 + face as usize * 4)? as usize } else { return Some(data.to_vec()) };
    let tables = u16_at(data, offset + 4)? as usize;
    let mut output = data.get(offset..offset + 12 + tables * 16)?.to_vec();
    for i in 0..tables {
        let record = 12 + i * 16;
        let start = u32_at(&output, record + 8)? as usize;
        let length = u32_at(&output, record + 12)? as usize;
        let position = output.len() as u32;
        output[record + 8..record + 12].copy_from_slice(&position.to_be_bytes());
        output.extend_from_slice(data.get(start..start + length)?);
        while output.len() % 4 != 0 { output.push(0); }
    }
    Some(output)
}

/// The installed font file for `name`, as standalone TrueType/OpenType bytes.
pub fn find(name: &str) -> Option<Vec<u8>> {
    let key = normalize(name);
    if key.is_empty() { return None; }
    let index = index();
    let (path, face) = candidates(&key).iter().find_map(|candidate| index.get(candidate))?;
    extract_face(&std::fs::read(path).ok()?, *face)
}

/// Names to try for `key`: itself, with or without a trailing "mt", and metric-compatible
/// stand-ins for the standard PDF fonts (Helvetica, Times, Courier) that PDFs often don't embed.
fn candidates(key: &str) -> Vec<String> {
    let mut names = vec![key.to_string(), format!("{key}mt")];
    if let Some(short) = key.strip_suffix("mt") { names.push(short.to_string()); }
    let bold = key.contains("bold");
    let italic = key.contains("italic") || key.contains("oblique");
    let style = match (bold, italic) { (true, true) => "bolditalic", (true, false) => "bold", (false, true) => "italic", _ => "" };
    let families: &[&str] = if key.starts_with("helvetica") || key.starts_with("arial") {
        &["arial", "liberationsans", "nimbussans", "dejavusans"]
    } else if key.starts_with("times") {
        &["timesnewromanps", "timesnewroman", "liberationserif", "nimbusroman", "dejavuserif"]
    } else if key.starts_with("courier") {
        &["couriernewps", "couriernew", "liberationmono", "nimbusmonops", "dejavusansmono"]
    } else { &[] };
    for family in families {
        names.push(format!("{family}{style}mt"));
        names.push(format!("{family}{style}"));
        if style.is_empty() { names.push(format!("{family}regular")); names.push(format!("{family}book")); }
    }
    names
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[cfg(windows)]
    fn windows_has_turkish_capable_stand_ins_for_new_text() {
        // New text layers ask for these names; Windows must answer with Arial, Times New Roman, Courier New.
        for name in ["Helvetica", "Helvetica-Bold", "Helvetica-Oblique", "Helvetica-BoldOblique", "Times-Roman", "Times-Bold", "Courier"] {
            let bytes = find(name).unwrap_or_else(|| panic!("{name} not found"));
            let table_count = u16::from_be_bytes([bytes[4], bytes[5]]) as usize;
            let has_cmap = (0..table_count).any(|i| &bytes[12 + i * 16..16 + i * 16] == b"cmap");
            assert!(has_cmap, "{name} has no cmap table");
        }
    }

    #[test]
    fn lists_installed_fonts_by_full_name() {
        if !Path::new("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf").exists() { return; }
        let names = list();
        assert!(names.iter().any(|name| name == "DejaVu Sans Bold"), "{names:?}");
        assert!(find("DejaVu Sans Bold").is_some());
    }

    #[test]
    fn normalizes_subset_prefixes_and_punctuation() {
        assert_eq!(normalize("ABCDEF+Arial-BoldMT"), "arialboldmt");
        assert_eq!(normalize("Times New Roman,Bold"), "timesnewromanbold");
        assert_eq!(normalize("abc+Name"), "abcname");
    }

    #[test]
    fn finds_an_installed_font_by_postscript_name() {
        // Only meaningful where DejaVu is installed (most Linux CI images).
        if !Path::new("/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf").exists() { return; }
        let bytes = find("CAAAAA+DejaVuSerif-Bold").expect("font found");
        assert_eq!(&bytes[0..4], &[0, 1, 0, 0]);
    }

    #[test]
    fn standard_pdf_fonts_have_installed_stand_ins() {
        assert!(candidates("helveticabold").contains(&"arialboldmt".to_string()));
        assert!(candidates("timesroman").contains(&"timesnewromanpsmt".to_string()));
        assert!(candidates("courieroblique").contains(&"couriernewpsitalicmt".to_string()));
    }

    #[test]
    fn extracts_one_face_from_a_collection() {
        let Some(path) = ["/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc", "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc", "/System/Library/Fonts/Helvetica.ttc"]
            .into_iter().find(|path| Path::new(path).exists()) else { return };
        let data = std::fs::read(path).unwrap();
        let face = extract_face(&data, 1).expect("face");
        let mut file = tempfile(&face);
        assert!(!face_names(&mut file, 0).unwrap().is_empty());
    }

    fn tempfile(bytes: &[u8]) -> File {
        let path = env::temp_dir().join(format!("eko-font-test-{}.ttf", std::process::id()));
        std::fs::write(&path, bytes).unwrap();
        File::open(path).unwrap()
    }
}
