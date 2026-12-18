# Philosofights

A deck-building card game of philosophers, Logic and Fallacies, playable in the browser.
Play solo against computer players, pass and play on one screen, or online with friends:
one person opens a room and the others join with its 4-letter code.

Online play connects browsers directly (WebRTC) through the free public PeerJS service,
so no sign-in or server of your own is needed. The host's browser runs the game, so the
host keeps the page open until the game ends.

## Run it

It is a static site: serve this folder with any web server (GitHub Pages is set up for it),
or locally with `python3 -m http.server` and open http://localhost:8000.

## Credits

Card art: public-domain works; sources are listed in `cards/CREDITS.txt`.
Libraries: three.js (`vendor/three-LICENSE.txt`) and PeerJS (`vendor/peerjs-LICENSE.txt`), both MIT.
