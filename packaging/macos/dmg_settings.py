"""Finder layout for the distributable DMG, written without scripting Finder.

The macOS build job sets these paths after Tauri has created EKO PDF.app.
"""

import os
import subprocess

app = os.environ["EKO_PDF_APP"]

files = [app]
symlinks = {"Applications": "/Applications"}
icon = None
background = "#f6f3ed"

# A solid Finder background needs no .background.png or .VolumeIcon.icns
# entries, so a user showing hidden files still sees a clean window.
hide = []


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
window_rect = ((220, 130), (640, 340))
default_view = "icon-view"
show_toolbar = False
show_sidebar = False
show_status_bar = False
show_pathbar = False
show_tab_view = False
icon_size = 112
text_size = 13
label_pos = "bottom"
arrange_by = None
icon_locations = {"EKO PDF.app": (170, 170), "Applications": (470, 170)}
