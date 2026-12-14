// The original profile keeps the pre-profile keys, including saved skills.
const Characters = (() => {
  const store = 'synapse-characters-v1',
    widths = [8, 16, 24, 32, 48, 64];
  const palette = ['#d35f42', '#247f97', '#4568bd', '#6443a2', '#517840', '#d28b17'];
  const fallback = {
    id: 'original',
    name: 'Alex',
    color: palette[0],
    width: 16,
    edits: {},
    skill: 'Wave',
  };
  let roster = [fallback],
    active = fallback,
    editingProfile,
    imported,
    removeModel = false;
  const networks = new Map();
  const suffix = (p) => (p.id === 'original' ? '' : ':' + p.id);
  const cleanName = (name) => typeof name === 'string' && name.trim().length > 0 && name.length <= 32;
  function valid(p) {
    if (
      !p ||
      (p.skill !== undefined && !Motor.validName(p.skill)) ||
      !cleanName(p.name) ||
      !widths.includes(p.width) ||
      !/^#[a-f\d]{6}$/i.test(p.color) ||
      !p.edits ||
      typeof p.edits !== 'object' ||
      Array.isArray(p.edits)
    )
      return false;
    return Object.entries(p.edits).every(([id, e]) => {
      const [i, k] = id.split('/').map(Number);
      return (
        id === i + '/' + k &&
        Number.isInteger(i) &&
        Number.isInteger(k) &&
        i >= 0 &&
        i < 18 &&
        k >= 0 &&
        k < p.width &&
        e &&
        Number.isFinite(e.bias) &&
        Math.abs(e.bias) <= 2 &&
        Number.isFinite(e.weight) &&
        Math.abs(e.weight) <= 3 &&
        typeof e.muted === 'boolean'
      );
    });
  }
  function warn(text) {
    $('#profileError').textContent = text;
    $('#profileError').hidden = !text;
  }
  function persist() {
    try {
      localStorage.setItem(store, JSON.stringify({ roster, id: active.id }));
    } catch {
      warn('Changes are temporary. Export your character before leaving.');
    }
  }
  function remember(name) {
    if (active.skill !== name) {
      active.skill = name;
      persist();
    }
  }
  async function network(profile) {
    if (!networks.has(profile.width)) {
      const response = await fetch('physics/servo-' + profile.width + '.json');
      if (!response.ok) throw Error('Unable to load the chosen network. Try again.');
      networks.set(profile.width, await response.json());
    }
    return { ...networks.get(profile.width), edits: profile.edits };
  }
  function list() {
    $('#character').replaceChildren(...roster.map((p) => new Option(p.name, p.id)));
    $('#character').value = active.id;
    $('#characterCard').style.setProperty('--shirt', active.color);
    $('#characterInfo').textContent =
      (active.width * 18).toLocaleString() + ' motor neurons' + (active.avatar ? ' · GLB' : '');
    $('#evoName').textContent =
      active.name +
      ' · ' +
      active.width * 18 +
      ' motor neurons' +
      (active.avatar ? ' · Group models' : '');
  }
  async function activate(p, { file, skills, initial = false } = {}) {
    warn('');
    const net = await network(p);
    let rig;
    if (file) {
      if (file.size > 24 * 1024 * 1024) throw Error('Choose a GLB up to 24 MB.');
      const buffer = await file.arrayBuffer();
      rig = await parseAvatar(buffer);
      try {
        await avatarFile(p.id, buffer);
      } catch {
        disposeAvatar(rig.human);
        throw Error('This browser could not save the model. Check available storage.');
      }
      p.avatar = file.name;
    } else if (p.avatar) {
      try {
        rig = await parseAvatar(await avatarFile(p.id));
      } catch {
        warn('Model unavailable. Using the default body. Choose the GLB again in Edit.');
      }
    }
    const index = roster.findIndex((other) => other.id === p.id);
    if (index < 0) roster.push(p);
    else roster[index] = p;
    active = p;
    GoalEditor.bind(p);
    key = 'synapse-training-v1' + suffix(p);
    body.useNetwork(net);
    scene.character(rig, p.color);
    local.clear();
    goals.clear();
    undo = null;
    $('#undo').disabled = true;
    if (skills) {
      for (const row of skills) local.set(row.skill, row.weights);
      save();
    } else restore();
    list();
    refreshBank();
    Inspector.reset();
    if (!initial) setView($('#brainView').ariaPressed === 'true' ? 1 : 0);
    chooseMode('teach');
    changeSkill(bank.has(p.skill) ? p.skill : bank.keys().next().value);
    persist();
  }
  function widthText() {
    const width = Number($('#brainSize').value);
    $('#widthInfo').textContent =
      '18 motors × ' +
      width +
      ' neurons each.' +
      (editingProfile && width !== active.width
        ? ' Changing size resets neuron edits and scores. Skills stay saved.'
        : ' Larger brains use more processing power.');
  }
  function modelText() {
    const file = $('#avatar').files[0];
    const name = file?.name || (!removeModel && editingProfile && active.avatar);
    $('#defaultModel').hidden = !name;
    $('#modelCaption').textContent = name ? 'Model · ' + name : 'Default studio character';
    $('#colors').hidden = !!name;
    $('label[for=tint]').hidden = !!name;
  }
  function form(edit) {
    editingProfile = edit;
    imported = undefined;
    removeModel = false;
    $('#avatar').value = $('#jsonFile').value = $('#formError').textContent = '';
    $('#profileName').value = edit ? active.name : '';
    $('#brainSize').value = edit ? active.width : 16;
    $('#tint').value = edit ? active.color : palette[roster.length % palette.length];
    $('#exportProfile').hidden = !edit;
    $('#saveProfile').textContent = edit ? 'Save changes' : 'Create character';
    widthText();
    modelText();
    showDialog('profileForm', edit ? 'Edit character' : 'New character');
    $('#profileName').focus();
  }
  function exportProfile() {
    const { name, color, width, edits } = active;
    const data = {
      format: 'synapse-character-1',
      name,
      color,
      width,
      edits,
      rewardGoals: active.rewardGoals,
      task: active.task,
      skill,
      skills: [...local].map(([skill, weights]) => ({ skill, weights, version: 1 })),
    };
    const link = document.createElement('a');
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
    );
    link.download = name.replace(/[^a-z0-9 _-]/gi, '_') + '.synapse.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 3000);
  }
  async function importProfile() {
    const input = $('#jsonFile'),
      file = input.files[0];
    if (!file) return;
    try {
      if (file.size > 1024 * 1024) throw Error();
      const data = JSON.parse(await file.text());
      if (
        data.format !== 'synapse-character-1' ||
        !valid(data) ||
        (data.rewardGoals !== undefined && !RewardModel.validList(data.rewardGoals)) ||
        !Array.isArray(data.skills) ||
        data.skills.length > 200 ||
        !data.skills.every(Motor.valid)
      )
        throw Error();
      form(false);
      imported = data;
      $('#profileName').value = data.name;
      $('#brainSize').value = data.width;
      $('#tint').value = data.color;
      widthText();
      $('#dialogTitle').textContent = 'Import character';
      $('#formError').textContent =
        data.skills.length + ' local skills loaded. Choose a unique name to save.';
    } catch {
      $('#formError').textContent = 'Choose a valid Synapse character JSON file.';
    } finally {
      input.value = '';
    }
  }
  async function submit(e) {
    e.preventDefault();
    const name = $('#profileName').value.trim();
    if (
      !cleanName(name) ||
      roster.some(
        (p) => (!editingProfile || p.id !== active.id) && p.name.toLowerCase() === name.toLowerCase(),
      )
    ) {
      $('#formError').textContent = 'Choose a unique character name.';
      return;
    }
    const width = Number($('#brainSize').value);
    const previous = editingProfile ? active : imported;
    const p = {
      id: editingProfile ? active.id : crypto.randomUUID(),
      name,
      width,
      color: $('#tint').value,
      edits: previous?.width === width ? previous.edits : {},
      skill: previous?.skill || 'Wave',
      rewardGoals: previous?.rewardGoals || [],
      task: previous?.task,
      groupTask: editingProfile ? active.groupTask : undefined,
    };
    if (editingProfile && !removeModel && active.avatar) p.avatar = active.avatar;
    $('#formError').textContent = 'Preparing character…';
    const old = active;
    lock(true);
    try {
      await activate(p, { file: $('#avatar').files[0], skills: imported?.skills });
      if (old.id === p.id && old.avatar && !p.avatar) avatarFile(p.id, null).catch(() => {});
      $('#modal').close();
    } catch (error) {
      $('#formError').textContent = error.message || 'Could not load this character.';
    } finally {
      lock(false);
    }
  }
  function lock(value) {
    for (const field of all(
      '#profileForm input,#profileForm button,#profileForm select,#close,#character,#newCharacter,#editCharacter,#train,#evolveView',
    ))
      field.disabled = value;
    $('#modal').oncancel = value ? (e) => e.preventDefault() : null;
    $('#studio').inert = value;
    $('nav').inert = value;
  }
  async function init() {
    networks.set(16, body.network);
    try {
      const data = JSON.parse(localStorage.getItem(store));
      if (data?.roster?.length && data.roster.every((p) => valid(p) && typeof p.id === 'string')) {
        roster = data.roster;
        active = roster.find((p) => p.id === data.id) || roster[0];
      }
    } catch {}
    for (const w of widths) $('#brainSize').add(new Option((18 * w).toLocaleString() + ' neurons', w));
    for (const color of palette) {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', 'Shirt ' + color);
      b.style.background = color;
      b.onclick = () => ($('#tint').value = color);
      $('#colors').append(b);
    }
    $('#newCharacter').onclick = () => form(false);
    $('#editCharacter').onclick = () => form(true);
    $('#brainSize').onchange = widthText;
    $('#avatar').onchange = modelText;
    $('#defaultModel').onclick = () => {
      removeModel = true;
      $('#avatar').value = '';
      modelText();
    };
    $('#profileForm').onsubmit = submit;
    $('#exportProfile').onclick = exportProfile;
    $('#importProfile').onclick = () => $('#jsonFile').click();
    $('#jsonFile').onchange = importProfile;
    $('#character').onchange = async (e) => {
      const p = roster.find((row) => row.id === e.target.value);
      lock(true);
      try {
        await activate(p);
      } catch (error) {
        list();
        warn(error.message);
      } finally {
        lock(false);
      }
    };
    try {
      await activate(active, { initial: true });
    } catch (error) {
      if (active.id === 'original' && active.width === 16) throw error;
      const profile = roster.find((p) => p.width === 16);
      if (!profile) throw error;
      await activate(profile, { initial: true });
      warn('Unable to restore the selected character. Select it again to retry.');
    }
  }
  return {
    init,
    persist,
    remember,
    get suffix() {
      return suffix(active);
    },
  };
})();
