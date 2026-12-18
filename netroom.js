// Online rooms without Claude: the same small interface the game uses on claude.ai
// (join(name) -> room with presence(), onPeers(), leave()), built on PeerJS (WebRTC).
// One player's browser holds the room's name on the PeerJS broker and relays everyone's
// presence to everyone. If that player leaves, another one takes the name over.
(function () {
  if (!window.Peer) return;
  const q = new URLSearchParams(location.search);
  const opts = { debug: 0 };
  // ?peer=host:port uses your own PeerJS server instead of the free public one.
  if (q.get('peer')) {
    const [host, port] = q.get('peer').split(':');
    Object.assign(opts, { host, port: +port || 443, path: '/', secure: q.get('peersecure') !== '0' && +port !== 9000 });
  }
  const uid = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');

  function join(name) {
    const hubId = 'philosofights-' + name.replace(/[^a-z0-9-]/gi, '');
    const myId = uid();
    let mine = {}, peer = null, hubConn = null, isHub = false, gone = false, listeners = [], last = [];
    const table = new Map();             // hub only: member id -> presence
    const conns = new Map();             // hub only: connection -> member id
    const emit = peers => { last = peers; listeners.forEach(fn => { try { fn({ peers }); } catch (e) { console.error(e); } }); };
    const view = list => list.map(x => ({ peer: x.id, sameTab: x.id === myId, presence: x.presence }));
    function hubBroadcast() {
      table.set(myId, mine);
      const list = [...table].map(([id, presence]) => ({ id, presence }));
      for (const c of conns.keys()) if (c.open) c.send({ t: 'all', list });
      emit(view(list));
    }
    function becomeHub(p) {
      isHub = true; peer = p;
      p.on('connection', c => {
        c.on('data', d => {
          if (!d || d.t !== 'p' || typeof d.id !== 'string') return;
          conns.set(c, d.id); table.set(d.id, d.presence || {});
          hubBroadcast();
        });
        c.on('close', () => { const id = conns.get(c); conns.delete(c); if (id) table.delete(id); hubBroadcast(); });
      });
      hubBroadcast();
    }
    function becomeMember(p, resolve, reject) {
      isHub = false; peer = p;
      const c = p.connect(hubId, { reliable: true });
      hubConn = c;
      c.on('open', () => { c.send({ t: 'p', id: myId, presence: mine }); resolve && resolve(); });
      c.on('data', d => { if (d && d.t === 'all' && Array.isArray(d.list)) emit(view(d.list)); });
      c.on('close', () => { if (!gone && hubConn === c) { hubConn = null; emit(last.filter(x => x.sameTab)); setTimeout(connect, 300 + Math.random() * 900); } });
      p.on('error', e => {
        if (e.type === 'peer-unavailable' && !gone) { p.destroy(); setTimeout(connect, 200 + Math.random() * 600); }
        else if (reject) reject(e);
      });
    }
    let tries = 0;
    function connect(resolve, reject) {
      if (gone) return;
      if (++tries > 40) { reject && reject(Object.assign(new Error('Could not reach the room'), { code: 'unreachable' })); return; }
      const p = new Peer(hubId, opts);
      p.on('open', () => { tries = 0; becomeHub(p); resolve && resolve(); });
      p.on('error', e => {
        if (e.type === 'unavailable-id') {
          p.destroy();
          const m = new Peer(opts);
          m.on('open', () => { tries = 0; becomeMember(m, resolve, reject); });
          m.on('error', e2 => { if (e2.type !== 'peer-unavailable' && reject) reject(e2); });
        } else if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error') {
          p.destroy(); setTimeout(() => connect(resolve, reject), 1000);
        } else if (reject) reject(e);
      });
    }
    return new Promise((resolve, reject) => {
      const room = {
        presence(patch) {
          mine = Object.assign({}, mine, patch);
          if (isHub) hubBroadcast();
          else if (hubConn && hubConn.open) hubConn.send({ t: 'p', id: myId, presence: mine });
          return Promise.resolve();
        },
        onPeers(fn) { listeners.push(fn); if (last.length) fn({ peers: last }); return () => { listeners = listeners.filter(x => x !== fn); }; },
        leave() { gone = true; try { peer && peer.destroy(); } catch {} },
      };
      connect(() => resolve(room), reject);
    });
  }
  window.NetRoom = { join, standalone: true };
})();
