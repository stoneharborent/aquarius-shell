# SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
# SPDX-License-Identifier: Apache-2.0
# A link that leads into another app: an e-mail address, a call, a meeting.
# What isn't in here still comes from Firefox.

permission-dialog-description =
    { $scheme ->
        [mailto] This site wants to write an e-mail. Go on?
        [tel] This site wants to call a number. Go on?
       *[other] This site wants to open another app. Go on?
    }
permission-dialog-description-host =
    { $scheme ->
        [mailto] { $host } wants to write an e-mail. Go on?
        [tel] { $host } wants to call a number. Go on?
       *[other] { $host } wants to open another app. Go on?
    }
permission-dialog-description-app = This site wants to open { $appName }. Go on?
permission-dialog-description-host-app = { $host } wants to open { $appName }. Go on?
permission-dialog-description-system-app = Open { $appName }?
permission-dialog-description-system-noapp = Open another app?
permission-dialog-remember = Don't ask again for <strong>{ $host }</strong>
permission-dialog-remember-file = Don't ask again for this file
permission-dialog-remember-extension = Don't ask again for this add-on
permission-dialog-btn-open-link =
    .label = Open
permission-dialog-btn-choose-app =
    .label = Choose the app…
permission-dialog-unset-description = In the next step you choose which app does that.
permission-dialog-set-change-app-link = Take another app

chooser-window =
    .title = Choose an app
chooser-dialog =
    .buttonlabelaccept = Open
chooser-dialog-description = Which app takes care of that?
chooser-dialog-remember = Always take this one, and don't ask again
chooser-dialog-remember-extra = You can change that in the settings.
choose-other-app-description = Another app
choose-other-app-window-title = Another app
choose-dialog-privatebrowsing-disabled = Not in private windows
