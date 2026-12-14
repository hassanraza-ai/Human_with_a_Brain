// Address a neuron by motor channel and unit number, never by its
// screen position. These exact values feed the next physics step.
const Inspector = (() => {
  let selected = null,
    last = -1;
  const history = [];
  const channel = () => Number($('#channel').value);
  const id = (c) => c.i + '/' + c.k;
  const label = (k) => 'Neuron ' + (k + 1);
  function changed() {
    if (run?.custom) finish(true);
    if (mode === 'reward' && GoalEditor.current()) resetMetrics();
    body.applyEdits();
    Characters.persist();
    refresh();
    // A paused edit gets a short physical response without moving the timeline.
    if (!playing && !editing && !holding) previewTime = 0.42;
  }
  function edit(mute) {
    if (!selected) return;
    const { drive, k } = selected;
    const entry = {
      bias: Number($('#excitation').value),
      weight: Number($('#connection').value),
      muted: mute ?? !!drive.silenced[k],
    };
    body.network.edits[id(selected)] = entry;
    changed();
  }
  function refresh() {
    const count = Object.keys(body.network.edits).length;
    $('#editedCount').textContent = count ? count + ' edited' : 'Original settings';
    $('#restoreCircuit').disabled = !count;
    $('#neuronDetails').hidden = $('#silence').hidden = !selected;
    if (!selected) {
      $('#unit').value = '';
      return;
    }
    const { drive, i, k } = selected;
    $('#channel').value = i;
    $('#unit').value = k;
    $('#excitation').value = drive.bias[k];
    $('#connection').value = drive.weights[k];
    fill($('#excitation'));
    fill($('#connection'));
    $('#biasValue').textContent = drive.bias[k].toFixed(2);
    $('#weightValue').textContent = drive.weights[k].toFixed(3);
    $('#silence').textContent = drive.silenced[k] ? 'Enable neuron' : 'Silence neuron';
    $('#resetUnit').disabled = !body.network.edits[id(selected)];
  }
  function inspect(control) {
    if (selected?.i !== control?.i || selected?.k !== control?.k) {
      selected = control;
      last = -1;
      history.length = 0;
      refresh();
    }
    if (!control || clock === last) return;
    last = clock;
    const { drive, k } = control;
    $('#activation').textContent = drive.units[k].toFixed(2);
    $('#output').textContent = drive.output.toFixed(2);
    history.push([drive.units[k], drive.output]);
    if (history.length > 120) history.shift();
    const ctx = $('#trace').getContext('2d');
    ctx.clearRect(0, 0, 600, 104);
    ctx.fillStyle = '#26354a';
    ctx.fillRect(0, 51, 600, 2);
    ['#5ce4be', '#ffbc68'].forEach((color, j) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      history.forEach((v, index) => ctx.lineTo(598 - 5 * (history.length - 1 - index), 52 - 46 * v[j]));
      ctx.stroke();
    });
  }
  function strongest() {
    const i = channel(),
      d = body.drives[i];
    let k = 0;
    for (let n = 1; n < d.units.length; n++) {
      if (Math.abs(d.units[n]) > Math.abs(d.units[k])) k = n;
    }
    scene.focusUnit(i, k);
  }
  function reset() {
    selected = null;
    $('#channel').replaceChildren(...Motor.names.map((_, i) => new Option(Motor.jointName(i), i)));
    $('#unit').replaceChildren(
      new Option('Select a neuron…', ''),
      ...body.network.hidden.map((_, k) => new Option(label(k), k)),
    );
    $('#unit').options[0].disabled = true;
    $('#channel').onchange = strongest;
    $('#strong').onclick = strongest;
    $('#unit').onchange = (e) => scene.focusUnit(channel(), Number(e.target.value));
    $('#excitation').oninput = $('#connection').oninput = () => edit();
    $('#silence').onclick = () => edit(!selected.drive.silenced[selected.k]);
    $('#resetUnit').onclick = () => {
      delete body.network.edits[id(selected)];
      changed();
    };
    $('#restoreCircuit').onclick = () => {
      for (const key of Object.keys(body.network.edits)) delete body.network.edits[key];
      changed();
    };
    refresh();
  }
  return {
    inspect,
    reset,
    clear() {
      selected = null;
      refresh();
    },
  };
})();
