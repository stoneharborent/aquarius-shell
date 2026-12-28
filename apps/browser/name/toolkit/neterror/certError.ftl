# SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
# SPDX-License-Identifier: Apache-2.0
# When a site can't prove who it is, and what the pages about other problems are called.

connectionFailure-title = This site doesn't answer
dnsNotFound-title = This site can't be found
internet-connection-offline-title = This computer isn't online
netOffline-title = This computer isn't online
netTimeout-title = This site doesn't answer
netReset-title = The connection was cut off
netInterrupt-title = The connection was cut off
httpErrorPage-title = Something is wrong with this site
serverError-title = Something is wrong with this site
fileNotFound-title = This file isn't there
unknownProtocolFound-title = This address leads nowhere
redirectLoop-title = This site sends you around in circles

fp-certerror-page-title = Be careful
fp-certerror-body-title = Be careful. Something isn't right here.
fp-certerror-intro = Somebody may be pretending to be <strong>{ $hostname }</strong>, to get at your passwords, messages or card numbers.
fp-certerror-why-site-dangerous = What is wrong with it?
fp-certerror-what-can-you-do = What can you do?
fp-certerror-advanced-button = Tell me more
fp-certerror-hide-advanced-button = Less
fp-certerror-override-exception-button-2 = Go to { $hostname } anyway (risky)
fp-certerror-return-to-previous-page-recommended-button-2 = Go back
fp-certerror-view-certificate-link = Look at the site's certificate

# And what "Tell me more" tells, for each of the ways that this can go wrong. A site at home, like
# your own box or a router, has made its certificate itself.
fp-certerror-advanced-title = More about it
fp-cert-error-code = Code: { $error }
fp-certerror-expired-into = <strong>{ $hostname }</strong> can't prove who it is right now. Either the site isn't set up right, or this computer's clock is wrong.
fp-certerror-transparency-intro = Somebody may be pretending to be <strong>{ $hostname }</strong>, to get at your passwords, messages or card numbers.
fp-certerror-self-signed-why-dangerous-body = A site proves who it is with a certificate, which works like an ID. This one has made its own, and nobody else vouches for it.
fp-certerror-self-signed-what-can-you-do-body = If this is your own box or router at home, that's normal, and you can go on. If it's a shop, a bank or your mail, go back.
fp-certerror-self-signed-important-note = At work, ask the people who look after the computers.
fp-certerror-unknown-issuer-why-dangerous-body = A site proves who it is with a certificate, which works like an ID. This browser doesn't know who gave this one out. Either the site isn't set up right, or somebody stands between you and it.
fp-certerror-unknown-issuer-what-can-you-do-body = Go back, and try again later. In a hotel or a café, sign in to their Wi-Fi first.
fp-certerror-bad-domain-why-dangerous-body = A site proves who it is with a certificate, which works like an ID. This one belongs to somebody else: it's for { $validHosts }, and not for { $hostname }.
fp-certerror-bad-domain-what-can-you-do-body = Look at the address again. Is it the one you meant? If it is, only the site can repair this.
fp-certerror-expired-why-dangerous-body = A site proves who it is with a certificate, which works like an ID. This one ran out on { DATETIME($date, month: "long", day: "numeric", year: "numeric") }.
fp-certerror-expired-what-can-you-do-body = This computer thinks that today is { DATETIME($date, month: "long", day: "numeric", year: "numeric") }. If that's right, only the site can repair this. If it's wrong, look at the time zone in Settings.
fp-certerror-pkix-not-yet-valid-why-dangerous-body = A site proves who it is with a certificate, which works like an ID. This one doesn't count before { DATETIME($date, month: "long", day: "numeric", year: "numeric") }, { DATETIME($date, timeStyle: "short") }.
fp-certerror-pkix-not-yet-valid-what-can-you-do-body = This computer thinks that it is { DATETIME($date, month: "long", day: "numeric", year: "numeric") }, { DATETIME($date, timeStyle: "short") }. If that's right, only the site can repair this. If it's wrong, look at the time zone in Settings.
fp-certerror-revoked-why-dangerous-body = A site proves who it is with a certificate, which works like an ID. The one of { $hostname } was taken back, and doesn't count any more.
fp-certerror-revoked-what-can-you-do-body = Only the site can repair this. Go back, and try again another day.
fp-certerror-untrusted-issuer-why-dangerous-body = A site proves who it is with a certificate, which works like an ID. The one of { $hostname } comes from somebody who isn't trusted any more.
fp-certerror-untrusted-issuer-what-can-you-do-body = Only the site can repair this. Go back, and try again another day.
fp-certerror-transparency-why-dangerous-body = A site proves who it is with a certificate, which works like an ID. Each of them has to stand in a public list, and the one of { $hostname } doesn't.
fp-certerror-transparency-what-can-you-do-body = Only the site can repair this. Go back, and try again another day.
fp-certerror-invalid-cert-why-dangerous = { $hostname } isn't set up right, so there is no safe way to it.
fp-certerror-clock-skew-intro = This computer's clock is wrong. It thinks that it is { DATETIME($now, dateStyle: "medium") }, and so no site can prove who it is. The clock sets itself from the internet: wait a minute, and open <strong>{ $hostname }</strong> again.
fp-certerror-clock-skew-what-can-you-do-body = Wait a minute, and open the site again. If this computer still thinks then that it is { DATETIME($now, dateStyle: "medium") }, look at the time zone in Settings.
