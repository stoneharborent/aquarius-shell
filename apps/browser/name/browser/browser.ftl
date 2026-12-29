# SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
# SPDX-License-Identifier: Apache-2.0
# What isn't in here still comes from Firefox.

# The desktop finds a window by its title, and that of a private one doesn't tell what is open there.
browser-main-private-window-title = { -brand-full-name }, private window

# The bars over a page: a window that it wanted to open, and a page that doesn't answer anymore.
popup-warning-message =
    { $popupCount ->
        [1] This site wanted to open another window.
       *[other] This site wanted to open { $popupCount } other windows.
    }
redirect-warning-with-popup-message =
    { $popupCount ->
        [0] This site wanted to take you to another one.
        [1] This site wanted to open another window, and to take you to another site.
       *[other] This site wanted to open { $popupCount } other windows, and to take you to another site.
    }
popup-warning-exceeded-message = This site wanted to open more than { $popupCount } other windows.
popup-warning-exceeded-with-redirect-message = This site wanted to open more than { $popupCount } other windows, and to take you to another site.
popup-warning-button =
    .label = Choose…
popups-infobar-allow2 =
    .label = Always let { $uriHost } do that
popups-infobar-dont-show-message2 =
    .label = Don't tell me about this anymore, on any site
edit-popup-settings2 =
    .label = Sites that may do that…
popup-show-popup-menuitem =
    .label = Open { $popupURI }
popup-trigger-redirect-menuitem =
    .label = Go to { $redirectURI }

process-hang-selected-tab-message = This page doesn't answer, and it slows everything down. You can wait, or stop it.
process-hang-nonspecific-tab-message = A page doesn't answer, and it slows everything down. You can wait, or stop it.
process-hang-specific-tab-message = “{ $title }” doesn't answer, and it slows everything down. You can wait, or stop it.
process-hang-addon-message = The add-on “{ $addonName }” slows everything down. You can wait, or stop it.
process-hang-stop-button =
    .label = Stop it
