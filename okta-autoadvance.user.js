// ==UserScript==
// @name         Okta Autoadvance
// @description  Moves through Okta sign-in for you: Next, AutoFill password submit, passkey Verify.
// @match        https://login.wsu.edu/*
// @match        https://*.okta.com/*
// @match        https://*.okta-emea.com/*
// @match        https://*.oktapreview.com/*
// @noframes
// @grant        none
// ==/UserScript==

(function() {
	'use strict';

	const done = new Set();
	const seenIdentifierFields = new WeakSet();

	function once(step, action) {
		if (done.has(step)) return;
		if (action()) done.add(step);
	}

	function clickSave(form) {
		const button = form?.querySelector('[data-se="save"]');
		if (!button) return false;
		button.click();
		return true;
	}

	function identifyStep() {
		const field = document.querySelector('[name="identifier"]');
		if (!field || seenIdentifierFields.has(field)) return;
		seenIdentifierFields.add(field);
		if (field.value) once('identify', () => clickSave(field.form));
	}

	// Safari AutoFill types about 5 ms per character. People need 50 ms or more.
	const AUTOFILL_GAP_MS = 20;
	const AUTOFILL_STREAK = 3;
	const passwordState = new WeakMap();

	function onPasswordInput(event) {
		const input = event.target;
		if (!(input instanceof HTMLInputElement) || input.name !== 'credentials.passcode') return;

		let state = passwordState.get(input);
		if (!state) {
			state = { last: -Infinity, length: 0, streak: 0, timer: 0 };
			passwordState.set(input, state);
		}

		const grew = input.value.length > state.length;
		const fast = event.timeStamp - state.last < AUTOFILL_GAP_MS;
		state.streak = grew && fast ? state.streak + 1 : 0;
		state.last = event.timeStamp;
		state.length = input.value.length;

		clearTimeout(state.timer);
		if (state.streak >= AUTOFILL_STREAK) {
			state.timer = setTimeout(() => once('password', () => clickSave(input.form)), 150);
		}
	}

	function passkeyStep() {
		if (!document.querySelector('[data-se~="auth-header"] [data-se~="mfa-webauthn"]')) return;
		const button = document.querySelector('#okta-sign-in [data-se="button"]');
		// English label check: the passkey setup page uses the same button, labeled "Set up".
		if (!button || button.disabled || button.textContent.trim() !== 'Verify') return;
		once('passkey', () => {
			if (navigator.userActivation?.isActive) button.click();
			else button.focus();
			return true;
		});
	}

	function run() {
		if (!document.querySelector('#okta-sign-in')) return;
		identifyStep();
		passkeyStep();
		if (done.has('passkey')) observer.disconnect();
	}

	const observer = new MutationObserver(run);
	observer.observe(document.documentElement, { childList: true, subtree: true });
	setTimeout(() => {
		if (!document.querySelector('#okta-sign-in')) observer.disconnect();
	}, 15000);
	document.addEventListener('input', onPasswordInput, true);
	run();
})();
