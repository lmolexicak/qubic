let modalEl = null;

function ensureModal() {
  if (modalEl) return modalEl;

  modalEl = document.createElement('div');
  modalEl.className = 'modal-backdrop';
  modalEl.setAttribute('role', 'dialog');
  modalEl.setAttribute('aria-modal', 'true');
  modalEl.setAttribute('aria-labelledby', 'rules-modal-title');
  modalEl.hidden = true;

  modalEl.innerHTML = `
    <div class="modal-card">
      <div class="modal-header">
        <h2 id="rules-modal-title">Pravidlá Qubic (3D Piškvorky 4×4×4)</h2>
        <button type="button" class="btn-icon" data-close-rules aria-label="Zavrieť pravidlá">✕</button>
      </div>
      <div class="modal-body">
        <p><strong>Cieľ hry:</strong> Ako prvý vytvoriť neprerušenú líniu <strong>4 svojich kameňov</strong> kdekoľvek v kocke 4×4×4. Hrá sa <strong>bez gravitácie</strong> — kameň môžeš položiť na ľubovoľné voľné políčko na ktoromkoľvek poschodí.</p>
        <h3>4 poschodia v 3D veži</h3>
        <p>Hracia plocha tvorí 3D vežu zo 4 šikmých poschodí nad sebou: <strong>P1 (spodok)</strong> až <strong>P4 (vrch)</strong>. Pri ukázaní alebo označení políčka sa jemne podsvieti rovnaký stĺpec <code>(A–D, 1–4)</code> a spojí sa vertikálnym lúčom cez všetky 4 poschodia.</p>
        <h3>76 výherných línií</h3>
        <ul>
          <li><strong>48 rovných línií:</strong> vodorovne po riadkoch, zvislo po stĺpcoch a vertikálne cez všetky 4 poschodia.</li>
          <li><strong>24 rovinných uhlopriečok:</strong> diagonály na jednom poschodí alebo šikmo cez poschodia v jednom riadku/stĺpci.</li>
          <li><strong>4 priestorové 3D uhlopriečky:</strong> z rohu spodného poschodia až do protiľahlého rohu horného poschodia (napr. <code>P1·A1 → P2·B2 → P3·C3 → P4·D4</code>).</li>
        </ul>
        <h3>Ovládanie</h3>
        <p>Klikaj alebo ťukaj priamo na políčka v 3D veži. Na dotykových zariadeniach je predvolene zapnuté <strong>2-krokové potvrdzovanie</strong> (1. ťuknutie zobrazí ducha guľôčky, 2. ťuknutie alebo tlačidlo <em>Potvrdiť ťah</em> ťah potvrdí).</p>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-primary" data-close-rules>Rozumiem</button>
      </div>
    </div>
  `;

  modalEl.addEventListener('click', (e) => {
    if (e.target === modalEl || e.target.closest('[data-close-rules]')) {
      closeRulesModal();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modalEl && !modalEl.hidden) {
      closeRulesModal();
    }
  });

  document.body.appendChild(modalEl);
  return modalEl;
}

export function openRulesModal() {
  const el = ensureModal();
  el.hidden = false;
}

export function closeRulesModal() {
  if (modalEl) {
    modalEl.hidden = true;
  }
}

export function initRulesTrigger(selector = '[data-open-rules]') {
  document.querySelectorAll(selector).forEach((btn) => {
    btn.addEventListener('click', () => openRulesModal());
  });
}
