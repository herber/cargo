// Profiles and skills: lists you can change.
const html = require('xou');
const icon = require('../icons');
const skills = require('../skills');
const store = require('../utils/store');
const { colors } = require('../theme');

module.exports = (emitter, state, kit) => {
  const profiles = () => {
    const box = html`<div class="stack"></div>`;
    const save = list => {
      store.set('profiles', list);
      emitter.emit('profile-changed');
      state.changed();
      draw();
    };
    const draw = () => {
      const list = state.profiles();
      box.replaceChildren(
        ...list.map(p => {
          const name = html`<input type="text" class="field" value="${p.name}" aria-label="Profile name">`;
          name.addEventListener('change', () =>
            save(list.map(x => (x == p ? { ...x, name: name.value.trim() || x.name } : x)))
          );
          const tint = html`<input type="range" min="0" max="2" step="0.25" value="${String(p.tint)}" title="Color strength" aria-label="Color strength">`;
          tint.addEventListener('change', () =>
            save(list.map(x => (x == p ? { ...x, tint: Number(tint.value) } : x)))
          );
          const line = html`<div class="profile-row">${name}
          <div class="swatches">${Object.keys(colors).map(c => html`<button class="swatch ${c} ${p.color == c ? 'on' : ''}" title="${c}" onclick=${() => save(list.map(x => (x == p ? { ...x, color: c } : x)))}></button>`)}</div>${tint}</div>`;
          if (p.id != 'default')
            line.appendChild(
              html`<button class="tool" title="Remove profile and close its tabs" onclick=${() => {
                save(list.filter(x => x != p));
                emitter.emit('profile-removed', p.id);
              }}>${icon('trash')}</button>`
            );
          return line;
        }),
        html`<button class="btn" onclick=${() => save([...state.profiles(), { id: `p${Date.now()}`, name: `Profile ${state.profiles().length + 1}`, color: Object.keys(colors)[state.profiles().length % 6], tint: 1 }])}>Add profile</button>`
      );
    };
    draw();
    return box;
  };

  const skillList = () => {
    const box = html`<div class="stack"></div>`;
    const draw = () => {
      const source = html`<input type="url" class="field" placeholder="https://github.com/owner/repo or …/SKILL.md" aria-label="GitHub skill or repository URL">`;
      const name = html`<input type="text" class="field" placeholder="name" aria-label="Skill name">`;
      const prompt = html`<textarea class="field" rows="3" placeholder="What should it do?" aria-label="Skill prompt"></textarea>`;
      const importSkill = async () => {
        if (!source.value.trim()) return;
        try {
          const imported = await window.electronAPI.invoke('skill-import', source.value);
          skills.save([
            ...skills.custom().filter(s => s.name != imported.name),
            { ...imported, about: imported.about.slice(0, 240) }
          ]);
          emitter.emit('toast', { text: `Imported /${imported.name}` });
          draw();
        } catch (err) {
          emitter.emit('toast', { text: err.message.replace(/^.*?Error: /, '') });
        }
      };
      const add = () => {
        const id = name.value
          .trim()
          .toLowerCase()
          .replace(/^\//, '')
          .replace(/[^\w-]+/g, '-');
        if (!id || !prompt.value.trim()) return;
        skills.save([
          ...skills.custom().filter(s => s.name != id),
          { name: id, prompt: prompt.value.trim(), about: prompt.value.trim().slice(0, 60) }
        ]);
        draw();
      };
      box.replaceChildren(
        ...skills.custom().map(
          s =>
            html`<div class="setting"><div><span>/${s.name}</span><small>${s.about}${s.source ? ' · GitHub' : ''}</small></div><button class="tool" title="Delete skill" onclick=${() => {
              skills.save(skills.custom().filter(x => x != s));
              draw();
            }}>${icon('trash')}</button></div>`
        ),
        html`<div class="new-skill skill-import"><label>Import a GitHub Agent Skill${source}</label><small>Paste a public repository or direct SKILL.md link. Cargo imports one instruction file only; it never runs a skill’s scripts, opens its references, or grants it browser access.</small><button class="btn" onclick=${importSkill}>Import skill</button></div>`,
        html`<div class="new-skill">${name}${prompt}<button class="btn" onclick=${add}>Add skill</button></div>`
      );
    };
    draw();
    return box;
  };

  Object.assign(kit, { profiles, skillList });
};
