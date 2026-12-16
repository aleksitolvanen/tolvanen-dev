// Page-side parts of the web build. The export's head include loads this file
// before the engine starts; publish and serve scripts put it beside the page.
(function () {
	'use strict';

	// A phone's screen has more dots than the game needs and cannot draw them
	// all at speed, so the canvas gets at most 1.5 dots per point. A computer
	// keeps whatever its window reports. The engine reads this property for
	// the canvas size and for where a touch lands, so both stay in step.
	var MAX_TOUCH_DOTS = 1.5;
	if (window.matchMedia('(pointer: coarse)').matches && window.devicePixelRatio > MAX_TOUCH_DOTS) {
		Object.defineProperty(window, 'devicePixelRatio', {
			configurable: true,
			get: function () { return MAX_TOUCH_DOTS; }
		});
	}

	// A phone or tablet held upright gets an upright picture, unless the player
	// has chosen the sideways game with the Sideways button. Then the canvas and
	// the loading screen are turned a quarter turn clockwise, the picture's top at
	// the screen's right edge, for a player who turns the phone to the left. The
	// engine reads innerWidth and innerHeight to size its canvas, so it is then
	// told the sideways size. This runs before the engine; the game passes on the
	// saved choice as it starts, so the loading screen is always upright.
	var wide = Object.getOwnPropertyDescriptor(window, 'innerWidth');
	var high = Object.getOwnPropertyDescriptor(window, 'innerHeight');
	var canTurn = window.matchMedia('(pointer: coarse)').matches && !!(wide && wide.get && high && high.get);
	var sideways = false;
	function pageW() { return wide.get.call(window); }
	function pageH() { return high.get.call(window); }
	function upright() { return canTurn && pageW() < pageH(); }
	function turned() { return sideways && upright(); }
	if (canTurn) {
		Object.defineProperty(window, 'innerWidth', { configurable: true, get: function () { return turned() ? pageH() : pageW(); } });
		Object.defineProperty(window, 'innerHeight', { configurable: true, get: function () { return turned() ? pageW() : pageH(); } });
		var css = document.createElement('style');
		// The engine's page places #status by all four sides, so the far two are cleared
		css.textContent = '.gaas-turned #canvas, .gaas-turned #status { position: fixed; left: 0; top: 0;' +
			' transform-origin: 0 0; transform: translate(var(--gaas-short), 0) rotate(90deg); }' +
			' .gaas-turned #status { right: auto; bottom: auto; width: var(--gaas-long); height: var(--gaas-short); }';
		document.head.appendChild(css);
		var place = function () {
			var root = document.documentElement;
			root.style.setProperty('--gaas-long', Math.max(pageW(), pageH()) + 'px');
			root.style.setProperty('--gaas-short', Math.min(pageW(), pageH()) + 'px');
			root.classList.toggle('gaas-turned', turned());
		};
		// Added before the engine's own listener, so the turn is in place when it redraws
		window.addEventListener('resize', place);
		place();
	}
	window.gaasPicture = {
		turned: turned,
		upright: upright,
		setSideways: function (on) {
			if (sideways === !!on) return;
			sideways = !!on;
			window.dispatchEvent(new Event('resize'));
		}
	};

	// Safari mutes a page's sound while the phone's silent switch is on unless
	// the page declares that it plays media.
	if (navigator.audioSession) {
		try { navigator.audioSession.type = 'playback'; } catch (e) { /* older value set */ }
	}

	// The song plays in the page's own audio player: decoded for the engine's
	// sample playback it filled about 250 MB. The page keeps one player for
	// the whole visit, so the song carries on between menu and level.
	var SONG = 'GaasRoads.song.mp3';
	var VOLUME = Math.pow(10, -8 / 20); // the engine played it at -8 dB
	var player = null;
	var wanted = false;     // music on: the engine says so once it has read the save, so a song left off never starts
	var gestured = false;   // a key or tap has been seen; browsers allow sound after one

	function make() {
		if (!player) {
			player = new Audio(SONG);
			player.loop = true;
			player.volume = VOLUME;
			player.preload = 'auto';
			player.addEventListener('error', function () {
				console.warn('GaasRoads: the song ' + SONG + ' did not load');
			});
		}
		return player;
	}

	function apply() {
		if (!gestured) return;
		var p = make();
		if (wanted && p.paused) {
			var started = p.play();
			if (started && started.catch) started.catch(function () { gestured = false; });
		} else if (!wanted && !p.paused) {
			p.pause();
		}
	}

	// iOS counts a finger lifting, not one landing, as the gesture
	['keydown', 'touchend', 'pointerup', 'mouseup'].forEach(function (name) {
		window.addEventListener(name, function () {
			if (!gestured) { gestured = true; apply(); }
		}, true);
	});

	window.gaasSong = {
		setOn: function (on) { wanted = !!on; apply(); },
		state: function () {
			return { playing: !!player && !player.paused, time: player ? player.currentTime : 0,
				loop: !!player && player.loop, wanted: wanted };
		}
	};
	make();
})();

// A track from the player, for the menu's paste and load rows: a text they
// copied or a file they pick. Neither leaves the device. `done` gets the text,
// or null when the player gives up.
(function () {
	'use strict';
	var MAX_FILE = 1 << 20;

	function refocus() { var c = document.querySelector('canvas'); if (c) c.focus(); }

	// Where the browser keeps the clipboard from the page, the player pastes here
	function box(done) {
		var back = document.createElement('div');
		back.id = 'gaas-paste';
		back.style.cssText = 'position:fixed;inset:0;z-index:10;background:rgba(0,0,0,.8);display:flex;align-items:center;justify-content:center;font:16px sans-serif;color:#eee';
		back.innerHTML = '<form style="width:min(30em,88vw);box-sizing:border-box;display:flex;flex-direction:column;gap:12px;padding:16px;background:#181818;border:1px solid #555;border-radius:10px">' +
			'<label>Paste the track here<textarea rows="4" style="display:block;box-sizing:border-box;width:100%;margin-top:8px;font:16px monospace;background:#111;color:#eee;border:1px solid #888;border-radius:6px;padding:8px"></textarea></label>' +
			'<div style="display:flex;gap:8px;justify-content:flex-end">' +
			'<button type="button" style="min-height:44px;padding:0 18px;font:inherit;background:#222;color:#ccc;border:0;border-radius:6px">Cancel</button>' +
			'<button type="submit" style="min-height:44px;padding:0 18px;font:inherit;background:#d9bf59;color:#111;border:0;border-radius:6px">Play</button></div></form>';
		var text = back.querySelector('textarea');
		function end(value) { back.remove(); refocus(); done(value); }
		back.querySelector('form').onsubmit = function (e) { e.preventDefault(); end(text.value); };
		back.querySelector('button').onclick = function () { end(null); };
		back.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Escape') end(null); });
		document.body.appendChild(back);
		text.focus();
	}

	window.gaasTrack = {
		paste: function (done) {
			if (!navigator.clipboard || !navigator.clipboard.readText) { box(done); return; }
			navigator.clipboard.readText().then(done, function () { box(done); });
		},
		load: function (done) {
			var input = document.createElement('input');
			input.type = 'file';
			input.accept = '.txt,text/plain';
			input.onchange = function () {
				var file = input.files[0];
				refocus();
				if (!file) { done(null); return; }
				// A blank text is no track, so the menu says the file is none
				if (file.size > MAX_FILE) { done(' '); return; }
				file.text().then(done, function () { done(' '); });
			};
			input.click();
		}
	};
})();
