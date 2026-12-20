import { Game } from './Game.js';

const game = new Game();
game.start();

// Для отладки в консоли браузера (только в dev-режиме)
if (import.meta.env.DEV) window.game = game;
