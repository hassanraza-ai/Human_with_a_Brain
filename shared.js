const SharedBrain = (() => {
  const repo = 'hassanraza-ai/Human_with_a_Brain';
  const api = 'https://api.github.com/repos/' + repo;
  const github = 'https://github.com/' + repo;
  const format = /^brain\/updates\/[a-f0-9]{24}\.json$/;
  async function json(url) {
    const response = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw Error('GitHub returned ' + response.status);
    return response.json();
  }
  // Merge whole skill snapshots in weight space. Every accepted update and
  // the starting policy have one vote, independent of download or merge order.
  function average(records) {
    const bank = new Map(),
      counts = new Map();
    for (const row of records) {
      if (!Motor.valid(row)) throw Error('Invalid skill data');
      const sum = bank.get(row.skill) || Motor.blank();
      row.weights.forEach((w, i) => (sum[i] += w));
      bank.set(row.skill, sum);
      counts.set(row.skill, (counts.get(row.skill) || 0) + 1);
    }
    for (const [name, sum] of bank)
      bank.set(
        name,
        sum.map((x) => x / counts.get(name)),
      );
    return bank;
  }
  async function sync() {
    // Pin both the directory and its contents to the same revision.
    const head = await json(api + '/git/ref/heads/main');
    const sha = head.object.sha;
    if (!/^[a-f0-9]{40}$/.test(sha)) throw Error('Invalid GitHub revision');
    const tree = await json(api + '/git/trees/' + sha + '?recursive=1');
    if (tree.truncated) throw Error('Incomplete file listing');
    const files = tree.tree.filter((f) => f.type === 'blob' && format.test(f.path));
    const root = 'https://raw.githubusercontent.com/' + repo + '/' + sha + '/';
    const seed = await json(root + 'brain/seed.json');
    const updates = [];
    let skipped = 0;
    for (let i = 0; i < files.length; i += 6) {
      const batch = await Promise.all(
        files.slice(i, i + 6).map(async (f) => {
          if (f.size > 4096) return null;
          try {
            return await json(root + f.path);
          } catch (error) {
            if (error instanceof SyntaxError) return null;
            throw error;
          }
        }),
      );
      for (const record of batch) {
        if (Motor.valid(record)) updates.push(record);
        else skipped++;
      }
    }
    return { sha, bank: average([...seed, ...updates]), updates, skipped };
  }
  async function contribution(skill, weights) {
    const record = { version: 1, skill, weights: weights.map((w) => Number(w.toFixed(6))) };
    if (!Motor.valid(record)) throw Error('Invalid trained weights');
    const text = JSON.stringify(record) + '\n';
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    const id = [...new Uint8Array(hash)]
      .slice(0, 12)
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('');
    const filename = 'brain/updates/' + id + '.json';
    const url = github + '/new/main?' + new URLSearchParams({ filename, value: text });
    return { filename, url, text };
  }
  return { average, contribution, sync };
})();
