export const scene = `<div id="scene">
          <canvas id="cv-helix" tabindex="0" aria-label="Block helix. Drag to rotate, scroll along the chain, use arrow keys or plus and minus."></canvas>
          <canvas id="map" hidden></canvas>
          <div class="htip mono" id="helixTip" hidden></div>
        </div>
        <div class="hctl min" hidden id="helixCtl">
          <div style="display:flex;align-items:center;gap:8px">
            <span class="mono grow" id="helixPos" style="font-size:12px"></span>
            <button type="button" class="btn" id="helixLive" style="white-space:nowrap" hidden>Back to latest</button>
            <button type="button" class="iconbtn" id="hSettingsBtn" aria-expanded="false" aria-controls="hSettingsBody" aria-label="Show view settings" title="View settings">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
            </button>
          </div>
          <div id="hSettingsBody" class="hset">
            <label class="rng">Zoom <input type="range" id="hZoom" min="0" max="100" step="1"></label>
            <label class="rng">Spacing <input type="range" id="hSpacing" min="0" max="100" step="1"></label>
            <label class="chk"><input type="checkbox" id="hSpin" checked> Auto-rotate<span class="muted" id="hSpinNote" style="font-size:12px"></span></label>
            <div class="hsep">Blocks</div>
            <label class="rng">Shape <select id="hShape"><option value="slab">Slab</option><option value="rounded">Rounded slab</option><option value="cube">Cube</option><option value="disc">Coin</option><option value="hex">Hex prism</option><option value="orb">Orb</option></select></label>
            <label class="rng">Finish <select id="hFinish"><option value="matte">Matte</option><option value="glossy">Glossy</option><option value="toon">Toon</option></select></label>
            <p class="muted">Drag to rotate · scroll to travel · click to inspect · double-click to zoom.</p>
          </div>
        </div>`

export const sceneStyles = `.hctl{position:absolute;right:24px;top:24px;width:290px;display:flex;flex-direction:column;gap:10px;padding:14px;border:1px solid var(--ln);border-radius:12px;background:var(--sf);font-size:13px}
.hctl .rng{display:grid;grid-template-columns:64px 1fr;align-items:center;gap:10px;color:var(--mu);font-size:12px}
.hctl input[type=range]{width:100%;accent-color:var(--ac);min-height:28px}
.hctl .chk{display:flex;align-items:center;gap:8px;min-height:32px;color:var(--tx);font-size:13px;cursor:pointer}
.hctl .chk input{width:18px;height:18px;accent-color:var(--ac)}
.hctl.min{width:auto;padding:4px;gap:0}
.hset{display:flex;flex-direction:column;gap:10px;margin-top:4px}
.hctl.min #helixPos,.hctl.min .hset{display:none}
.iconbtn{display:grid;place-items:center;width:44px;height:44px;flex:0 0 auto;border:1px solid var(--ln);border-radius:10px;background:var(--bg);cursor:pointer;color:var(--tx)}
.iconbtn:hover{background:var(--sf2)}
.hctl select{width:100%;min-height:36px;padding:0 8px;border:1px solid var(--ln);border-radius:8px;background:var(--bg);color:var(--tx);font-size:13px}
.hctl{max-height:calc(100% - 48px);overflow:auto}
.htip{position:absolute;z-index:3;pointer-events:none;padding:8px 10px;border:1px solid var(--ln);border-radius:8px;background:var(--sf);font-size:12px;line-height:1.45;white-space:nowrap;box-shadow:0 6px 20px rgba(0,0,0,.25)}
#cv-helix{cursor:grab;touch-action:none}
#cv-helix.dragging{cursor:grabbing}
#cv-helix.over{cursor:pointer}`
