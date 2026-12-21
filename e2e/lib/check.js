// Minimal assertion/reporting helper. A journey gets one Checklist; `check` prints a line and throws on failure.
class Checklist {
  constructor(name) { this.name = name; this.passed = 0; this.notes = []; }
  check(label, ok, detail = '') {
    if (ok) { this.passed++; console.log(`    [ok]   ${label}`); return; }
    console.log(`    [FAIL] ${label}${detail ? `  -- ${detail}` : ''}`);
    throw new Error(`Check failed: ${label}${detail ? ` (${detail})` : ''}`);
  }
  note(msg) { this.notes.push(msg); console.log(`    [note] ${msg}`); }
}
module.exports = { Checklist };
