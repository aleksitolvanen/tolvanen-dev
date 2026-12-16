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
