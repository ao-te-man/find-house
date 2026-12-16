// 待保存的内容与最后一次确认落盘的快照分开。并发时按标记合并，绝不猜测同一条记录的取舍。
const equal = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

function conflict(label) {
  throw Object.assign(new Error(label + '已在另一页面修改，请先导出草稿再刷新核对'), { code: 'STORE_CONFLICT' });
}

export function mergeChanges(base, local, remote) {
  if (!equal(base.company, remote.company) || !equal(base.company, local.company)) conflict('公司位置或通勤');
  const settings = { ...local.settings };
  for (const key of new Set([...Object.keys(base.settings), ...Object.keys(remote.settings)])) {
    const value = remote.settings[key];
    if (equal(value, base.settings[key])) continue;
    if (!equal(settings[key], base.settings[key]) && !equal(settings[key], value)) conflict('设置');
    settings[key] = value;
  }
  const byId = list => new Map(list.map(p => [p.id, p]));
  const original = byId(base.places);
  const mine = byId(local.places);
  const latest = byId(remote.places);
  for (const id of new Set([...original.keys(), ...latest.keys()])) {
    const old = original.get(id), here = mine.get(id), there = latest.get(id);
    if (equal(old, there) || equal(here, there)) continue;
    if (!equal(old, here)) conflict('「' + (here || old || there).name + '」');
    if (there) mine.set(id, there);
    else mine.delete(id);
  }
  const places = [...mine.values()];
  return { settings, company: local.company, places };
}

export function createSaveQueue({ getStore, read, write, onMerge, onStatus }) {
  let base, revision, running = null, dirty = false, conflictError = null;
  let replacing = false;
  async function drain() {
    onStatus('saving');
    let collisions = 0;
    try {
      while (dirty) {
        const snapshot = structuredClone(getStore());
        dirty = false;
        try {
          const result = await write(snapshot, revision);
          if (!result?.ok || !result.revision) throw new Error('服务未确认保存，请刷新前先导出草稿');
          revision = result.revision;
          base = snapshot;
          replacing = false;
        } catch (err) {
          if (err.code !== 'STORE_CONFLICT' || replacing || ++collisions > 3) throw err;
          const remote = await read();
          if (remote.readonly || !remote.revision) throw new Error('读取最新版本失败，请重试');
          // read 等待期间可能又编辑了房源，此处取最新的内存内容。
          const merged = mergeChanges(base, getStore(), remote);
          base = structuredClone(remote);
          revision = remote.revision;
          dirty = true;
          onMerge(merged);
        }
      }
      onStatus('saved');
      return true;
    } catch (err) {
      dirty = true;
      if (['STORE_CONFLICT', 'STORE_CORRUPT', 'REVISION_REQUIRED'].includes(err.code)) conflictError = err;
      onStatus(conflictError ? 'locked' : 'error', err.message);
      return false;
    } finally {
      running = null;
    }
  }
  return {
    start(version) {
      if (!version) throw new Error('未读取到本地数据版本');
      base = structuredClone(getStore());
      revision = version;
    },
    save({ replace = false } = {}) {
      if (!revision || conflictError) return Promise.resolve(false);
      dirty = true;
      replacing ||= replace;
      if (!running) running = Promise.resolve().then(drain);
      return running;
    },
    async settled() {
      while (running) await running;
      return Boolean(revision && !dirty && !conflictError);
    },
    get pending() { return Boolean(dirty || running); },
    get revision() { return revision; }
  };
}
