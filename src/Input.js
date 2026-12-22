// Отслеживает нажатые клавиши по физическому коду (работает при любой раскладке)
export class Input {
  constructor() {
    this.keys = new Set();
    this.enabled = true; // в меню клавиши не управляют игрой
    window.addEventListener('keydown', (e) => { if (this.enabled) this.keys.add(e.code); });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  isDown(code) {
    return this.keys.has(code);
  }
}
