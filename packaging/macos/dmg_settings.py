"""Finder layout for the distributable DMG, written without scripting Finder.

The macOS build job sets these paths after Tauri has created EKO PDF.app.
"""

import os

app = os.environ["EKO_PDF_APP"]
artwork = os.environ["EKO_PDF_DMG_BACKGROUND"]
volume_icon = os.environ["EKO_PDF_DMG_ICON"]

files = [app]
symlinks = {"Applications": "/Applications"}
icon = volume_icon
background = artwork

# Finder metadata belongs on the disk image but never in its icon view.
hide = [".background", ".VolumeIcon.icns", ".DS_Store", ".fseventsd"]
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
icon_locations = {"EKO PDF.app": (190, 280), "Applications": (570, 280)}
