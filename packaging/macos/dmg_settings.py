"""Finder layout for the distributable DMG, written without scripting Finder.

The macOS build job sets these paths after Tauri has created EKO PDF.app.
"""

import os
import subprocess

app = os.environ["EKO_PDF_APP"]
artwork = os.environ["EKO_PDF_DMG_BACKGROUND"]

files = [app]
symlinks = {"Applications": "/Applications"}
icon = None
background = artwork

# No volume icon is copied. Position the required background file well beyond
# the Finder window too; some users explicitly show hidden files in Finder.
hide = [".background.png"]


def create_hook(mount_point, _options):
    # dmgbuild writes .DS_Store immediately after this hook. Set its Finder
    # invisible bit first so even a Mac set to show dotfiles keeps it out of
    # the installer's two-icon layout.
    ds_store = os.path.join(mount_point, ".DS_Store")
    open(ds_store, "ab").close()
    subprocess.check_call(["/usr/bin/SetFile", "-a", "V", ds_store])
    for name in (".fseventsd", ".Trashes"):
        path = os.path.join(mount_point, name)
        if os.path.exists(path):
            subprocess.check_call(["/usr/bin/SetFile", "-a", "V", path])


hide_extensions = ["EKO PDF.app"]
window_rect = ((220, 130), (760, 460))
default_view = "icon-view"
show_toolbar = False
show_sidebar = False
show_status_bar = False
show_pathbar = False
show_tab_view = False
icon_size = 116
text_size = 13
label_pos = "bottom"
arrange_by = None
icon_locations = {
    "EKO PDF.app": (190, 280),
    "Applications": (570, 280),
    ".background.png": (1800, 1800),
}
