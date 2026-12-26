
(() => {
  const DAY = 864e5;
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  const nameMatches = (pattern, host) => {
    const p = pattern.split('.'), t = host.split('.');
    return p.length === t.length && p.every((x, i) => x === t[i] || (i === 0 && x === '*'));
  };
  function judgeCert(v, today, trusted, revoked) {
    const bad = [];
    if (v.addr !== v.want) bad.push('addr');
    if (!nameMatches(v.name, v.addr)) bad.push('name');
    if (today < v.from || today > v.to) bad.push('term');
    if (!trusted.includes(v.issuer)) bad.push('issuer');
    if (revoked.includes(v.serial)) bad.push('serial');
    return bad;
  }
  const serial = () => Array.from({ length: 4 }, () => Math.floor(Math.random() * 256).toString(16).toUpperCase().padStart(2, '0')).join(' ');
  function makeVisitor(ep, kind, today, revoked, avoid = []) {
    const sites = Object.keys(ep.sites), site = pick(sites.filter(s => !avoid.includes(s))), age = 20 + Math.floor(Math.random() * 100);
    const v = { kind, site, want: site, addr: site, name: site, from: today - age * DAY, to: today + (ep.term_days - age) * DAY, issuer: pick(ep.trusted), serial: serial() };
    while (revoked.includes(v.serial)) v.serial = serial();
    const base = site.split('.').slice(1).join('.');
    if (kind === 'name') v.name = pick(sites.filter(s => s !== site));
    if (kind === 'expired') { v.to = today - (1 + Math.floor(Math.random() * 40)) * DAY; v.from = v.to - ep.term_days * DAY; }
    if (kind === 'notyet') { v.from = today + (2 + Math.floor(Math.random() * 20)) * DAY; v.to = v.from + ep.term_days * DAY; }
    if (kind === 'issuer') v.issuer = pick(ep.untrusted);
    if (kind === 'self') v.issuer = site;
    if (kind === 'wild_ok') v.name = '*.' + base;
    if (kind === 'wild_bad') { v.name = '*.' + base; v.want = v.addr = 'test.' + site; }
    if (kind === 'revoked') v.serial = pick(revoked);
    if (kind === 'alike') v.addr = v.name = ep.sites[site].alike;
    return v;
  }

  const OPENER = { herPub: 'herPriv', myPub: 'myPriv', myPriv: 'myPub', common: 'common' };
  function simulate(stage, set) {
    const mori = new Set(['myPub', 'herPub', 'herPriv']), eve = new Set(['myPub', 'herPub']);
    const opens = (who, key) => key === 'none' || who.has(OPENER[key]);
    const r = {};
    if (set.carry) {
      r.keyHidden = !opens(eve, set.carry);
      for (const who of [mori, eve]) if (opens(who, set.carry)) who.add('common');
    }
    if (set.body) {
      r.moriOpen = opens(mori, set.body);
      r.eveBlind = !opens(eve, set.body);
      r.fast = !stage.big || set.body === 'common';
    }
    if (set.sign) r.proof = !eve.has(set.sign) && mori.has(OPENER[set.sign]);
    r.ok = stage.want.every(k => r[k]);
    return r;
  }

  const EXPECT = { ok: '', wild_ok: '', name: 'name', wild_bad: 'name', expired: 'term', notyet: 'term', issuer: 'issuer', self: 'issuer', revoked: 'serial', alike: 'addr' };
  async function check(times = 2000) {
    const d = await fetch('theater.json').then(r => r.json()), out = [], today = Date.UTC(2026, 11, 22);
    for (const ep of d.episodes) {
      if (ep.game === 'gate') for (const kind in EXPECT) for (let i = 0; i < times; i++) {
        const revoked = [serial(), serial(), serial()], v = makeVisitor(ep, kind, today, revoked), got = judgeCert(v, today, ep.trusted, revoked).join();
        if (got !== EXPECT[kind]) out.push([kind, got, v]);
      }
      if (ep.game === 'parcel') for (const st of ep.stages) {
        const sets = st.slots.reduce((all, slot) => all.flatMap(x => slot.keys.map(k => ({ ...x, [slot.id]: k }))), [{}]), ok = sets.filter(x => simulate(st, x).ok);
        if (ok.length !== 1) out.push([st.title, ok]);
      }
    }
    return out;
  }

  window.HiyoriTheater = { judgeCert, makeVisitor, simulate, nameMatches, check, create };

  function create({ h, put, stage, quiz, findQuestion, progress, save, effect, clip, home }) {
    let data = null, run = 0;
    const load = async () => data ||= await fetch('theater.json').then(r => r.json());
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const record = () => (progress().theater ||= {});
    const hiyori = (face, tag) => {
      const img = h('img', { src: 'novel/hiyori-' + face + '.webp', alt: '' }), label = h('span', { class: 'th-tag', text: tag || 'ひより' });
      return { el: h('div', { class: 'th-actor', 'aria-hidden': 'true' }, img, label), face: f => { img.src = 'novel/hiyori-' + f + '.webp'; }, tag: t => { label.textContent = t; }, name: () => label.textContent };
    };
    const speakLine = line => { if (line?.id && data.voiced?.includes(line.id)) clip('voice/theater/' + line.id + '.mp3'); else clip(null); };
    const top = (ep, right) => h('div', { class: 'head th-head' }, h('button', { class: 'ghost', text: '← 小劇場', onclick: list }), h('strong', { text: ep.title }), right || null);
    const toTop = () => stage.scrollIntoView({ block: 'start' });
    const verdict = (cls, mk, text) => h('div', { class: 'verdict ' + cls }, h('span', { class: 'mk', text: mk }), h('span', { text }));

    async function list() {
      const id = ++run;
      try { await load(); } catch { put(stage, h('p', { text: '小劇場を読み込めませんでした。通信を確かめて、もう一度開いてください。' }), h('button', { class: 'ghost', text: '← メニューへ', onclick: home })); return; }
      if (id !== run) return;
      const rec = record();
      put(stage, h('div', { class: 'theater' },
        h('div', { class: 'th-lead' }, h('h2', { text: 'ひよりの小劇場' }), h('p', { text: '短い寸劇のあと、仕組みを自分の手で動かします。' })),
        h('div', { class: 'th-list' }, ...data.episodes.map((ep, i) => {
          const r = rec[ep.id];
          return h('button', { class: 'th-card', onclick: () => skit(ep) },
            h('span', { class: 'th-card-art', 'aria-hidden': 'true', style: `background-image:url(novel/${ep.bg}.webp)` }, h('img', { src: 'novel/hiyori-' + ep.skit[0].face + '.webp', alt: '' })),
            h('span', { class: 'th-card-text' }, h('small', { text: '第' + (i + 1) + '幕' }), h('strong', { text: ep.title }), h('span', { text: ep.learn }),
              h('i', { text: r ? '最高 ' + r.best + ' / ' + r.of : '約' + ep.minutes + '分' })));
        })), h('div', { class: 'row' }, h('button', { class: 'ghost', text: '← メニューへ', onclick: home }))));
      toTop();
    }

    async function skit(ep) {
      const id = ++run; await load(); if (id !== run) return;
      const actor = hiyori(ep.skit[0].face), box = h('p', { class: 'th-line' }), who = h('small'), count = h('span', { class: 'num' });
      const talk = h('div', { class: 'th-talk', 'aria-live': 'polite' }, who, box);
      let i = -1;
      const go = () => {
        if (id !== run) return;
        if (++i >= ep.skit.length) return play(ep);
        const line = ep.skit[i], you = line.who === 'you';
        who.textContent = you ? 'あなた' : 'ひより'; box.textContent = line.text; talk.classList.toggle('you', you);
        if (line.face) actor.face(line.face);
        count.textContent = `${i + 1} / ${ep.skit.length}`;
        if (i) effect('select');
        speakLine(line);
        nextBtn.textContent = i + 1 < ep.skit.length ? '次へ' : ep.game === 'gate' ? '門に立つ' : '鍵を選ぶ';
      };
      const nextBtn = h('button', { class: 'primary', text: '次へ', onclick: go });
      put(stage, h('div', { class: 'theater' }, top(ep, count),
        h('div', { class: 'th-scene', style: `background-image:url(novel/${ep.bg}.webp)`, onclick: go }, actor.el, talk),
        h('div', { class: 'row' }, h('button', { class: 'ghost', text: '寸劇を飛ばす', onclick: () => play(ep) }), nextBtn)));
      toTop(); nextBtn.focus({ preventScroll: true }); go();
    }
    const play = ep => (ep.game === 'gate' ? gate : parcel)(ep);

    const FIELD = { addr: 'アドレス欄', name: '名前', term: '有効期間', issuer: '発行者', serial: 'シリアル番号' };
    const WHY = { addr: 'アドレス欄', name: '名前', term: '期間', issuer: '発行者', serial: '失効' };
    function gate(ep) {
      const id = ++run, d = new Date(), today = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()), revoked = [serial(), serial(), serial()];
      const ymd = t => new Date(t).toISOString().slice(0, 10).replace(/-/g, '/');
      const queue = [], started = Date.now();
      const past = record()[ep.id], weak = past?.weak || [], missed = new Set();
      let last = [], n = 0, got = 0;
      for (const w of ep.waves) (past ? shuffle([...w.visitors]) : w.visitors).forEach((kinds, k) => {
        const v = makeVisitor(ep, past ? kinds.find(x => weak.includes(x)) || pick(kinds) : kinds[0], today, revoked, last);
        last = [v.site]; queue.push({ v, open: w.open, say: k ? null : w.say });
      });
      const total = queue.length, actor = hiyori('normal');
      const show = () => {
        if (id !== run) return;
        if (n >= queue.length) return finish(ep, got, total, Math.round((Date.now() - started) / 1000), [...missed], [...new Set([...missed].map(k => WHY[EXPECT[k]] || '本物の止めすぎ'))]);
        const { v, open, say, again } = queue[n], bad = judgeCert(v, today, ep.trusted, revoked);
        let mark = null, done = false;
        actor.face(say?.face || 'normal'); actor.tag('自称・' + ep.sites[v.site].tag);
        const talk = h('p', { class: 'th-line', text: say ? say.text : again ? 'さっき間違えた型です。もう一度。' : pick(ep.intro) });
        speakLine(say);
        const field = (key, value) => key !== 'addr' && !open.includes(key)
          ? h('div', { class: 'th-field off' }, h('span', { text: FIELD[key] }), h('b', { text: '（まだ見なくてよい）' }))
          : h('button', { class: 'th-field', 'data-f': key, 'aria-pressed': 'false', onclick: () => select(key) }, h('span', { text: FIELD[key] }, ep.rules[key] ? h('small', { text: ep.rules[key] }) : null), h('b', { text: value }));
        const addr = field('addr', v.addr), paper = h('div', { class: 'th-cert' }, h('div', { class: 'th-cert-title', text: 'サーバ証明書' }),
          field('name', v.name), field('term', ymd(v.from) + ' 〜 ' + ymd(v.to)), field('issuer', v.issuer), field('serial', v.serial));
        const memo = h('dl', { class: 'th-memo' }, h('dt', { text: '開きたい所' }), h('dd', { text: v.want }), h('dt', { text: '今日' }), h('dd', { text: ymd(today) }),
          open.includes('issuer') ? [h('dt', { text: '信頼する認証局' }), h('dd', { text: ep.trusted.join('・') })] : null,
          open.includes('serial') ? [h('dt', { text: '失効リスト' }), h('dd', {}, ...revoked.map(x => h('span', { text: x })))] : null);
        const fields = [addr, ...paper.querySelectorAll('button')];
        const stop = h('button', { class: 'th-stop', text: 'おかしい欄を押す', disabled: true, onclick: () => decide(true) });
        const pass = h('button', { class: 'th-pass', text: '通す', onclick: () => decide(false) });
        const choices = h('div', { class: 'th-choices' }, stop, pass);
        const stamp = h('div', { class: 'th-stamp', 'aria-hidden': 'true' }), after = h('div', { class: 'th-after', 'aria-live': 'polite' });
        const select = key => {
          if (done) return;
          mark = mark === key ? null : key;
          fields.forEach(f => f.setAttribute('aria-pressed', String(f.dataset.f === mark)));
          stop.disabled = !mark; stop.textContent = mark ? '止める（' + WHY[mark] + '）' : 'おかしい欄を押す';
          pass.disabled = !!mark; effect('select');
        };
        const decide = async stopping => {
          if (done) return; done = true;
          [...fields, pass, stop].forEach(b => { b.disabled = true; });
          const isBad = bad.length > 0, hit = isBad ? stopping && bad.includes(mark) : !stopping, half = isBad && stopping && !hit;
          stamp.textContent = stopping ? '止' : '通'; stamp.className = 'th-stamp on ' + (stopping ? 'stop' : 'pass'); effect(hit ? 'hit' : 'miss');
          await wait(450); if (id !== run) return;
          stamp.classList.add('rest');
          fields.forEach(f => { if (bad.includes(f.dataset.f)) f.classList.add('bad'); else if (f.dataset.f === mark) f.classList.add('miss'); });
          if (hit && !again) got++;
          if (!hit && !again) missed.add(v.kind);
          if (!hit && !again) queue.push({ v: makeVisitor(ep, v.kind, today, revoked, [v.site]), open, again: true });
          actor.face(hit ? (isBad ? pick(['pout', 'surprised', 'blush']) : 'relieved') : isBad && !stopping ? 'smug' : 'worry');
          const [said, key] = hit ? (isBad ? [ep.caught[v.kind], 'caught-' + v.kind] : [pick(ep.passed_ok)]) : half ? [ep.wrong_place, 'gate-place'] : isBad ? [ep.slipped[v.kind], 'slipped-' + v.kind] : [ep.turned_away, 'gate-away'];
          talk.textContent = said; speakLine({ id: key });
          n++;
          const next = h('button', { class: 'primary', text: n < queue.length ? '次の人' : '結果を見る', onclick: show });
          put(after, verdict(hit ? 'ok' : 'ng', hit ? '○' : half ? '△' : '×', hit ? (isBad ? '見抜いた' : '本物を通した') : half ? '欄が違う' : isBad ? '通してしまった' : '本物を止めた'),
            h('p', { class: 'why', text: ep.facts[v.kind] }), h('div', { class: 'row' }, next));
          choices.hidden = true;
          next.focus({ preventScroll: true }); after.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        };
        put(stage, h('div', { class: 'theater' }, top(ep, h('span', { class: 'num', text: again ? 'もう一度' : `${n + 1} / ${total} 人目` })),
          h('div', { class: 'th-gate' }, h('div', { class: 'th-visitor', 'data-tag': actor.name() }, actor.el, talk), h('div', { class: 'th-desk' }, addr, h('div', { class: 'th-cert-wrap' }, paper, stamp)), memo),
          choices, after));
        toTop();
      };
      show();
    }

    function parcel(ep) {
      const id = ++run, started = Date.now(), actor = hiyori('normal'), missed = [];
      const flip = (record()[ep.id]?.n || 0) % 2 === 1, [A, B] = ep.swap.names;
      const tx = t => flip ? t.replace(new RegExp(A + '|' + B, 'g'), m => m === A ? B : A) : t;
      const nm = k => tx(ep.keys[k].name), sayLine = line => speakLine(tx(line.text) === line.text ? line : null);
      let s = 0, got = 0;
      const step = (who, ok, text) => h('li', { class: ok ? 'ok' : 'ng' }, h('small', { text: tx(who) }), h('span', { class: 'mk', text: ok ? '○' : '×' }), h('span', { text: tx(text) }));
      const trace = (set, r) => {
        const out = [];
        if (set.sign) out.push(step('送り主の確かめ', r.proof, r.proof ? '先輩の公開鍵で確かめられました。すり替えると合わなくなります。' : ep.keys[set.sign].name + 'は私も持っています。先輩のふりができます。'));
        if (set.carry) out.push(step('途中：共通鍵', r.keyHidden, r.keyHidden ? '共通鍵の包みは開きません。' : set.carry === 'none' ? '共通鍵が見えています。写しておきました。' : '先輩の公開鍵で開きます。それ、誰でも持っています。'));
        if (set.body) {
          out.push(step('途中：中身', r.eveBlind, r.eveBlind ? '開きません。……気になります。' : set.body === 'common' ? '写した共通鍵で開きました。' : '先輩の公開鍵で開きました。公開鍵は私も持っています。'));
          out.push(step('届け先：森さん', r.moriOpen && r.fast, !r.moriOpen ? (set.body === 'common' ? '共通鍵が届いていないので、開けられません。' : ep.keys[set.body].name + 'で掛けると、開けられるのは先輩だけです。') : !r.fast ? '開きますが、計算が重くて、なかなか終わりません。' : '開きました。'));
        }
        return out;
      };
      const show = () => {
        if (id !== run) return;
        if (s >= ep.stages.length) return finish(ep, got, ep.stages.length, Math.round((Date.now() - started) / 1000), missed, missed);
        const st = ep.stages[s], set = {};
        let tries = 0, busy = false;
        actor.face(st.say.face); actor.tag('運ぶ人');
        const talk = h('p', { class: 'th-line', text: tx(st.say.text) }); sayLine(st.say);
        const react = k => { talk.textContent = tx(ep.react[k]); sayLine({ id: 'parcel-' + k, text: ep.react[k] }); };
        const stop = name => { const b = h('b'); return { el: h('li', {}, h('span', { text: name }), b), set: (cls, t) => { b.className = cls; b.textContent = t; } }; };
        const hub = stop('ひより'), goalBox = stop(tx(B)), way = h('ol', { class: 'th-way', 'aria-hidden': 'true' }, stop(tx(A)).el, hub.el, goalBox.el);
        const route = h('ol', { class: 'th-route', 'aria-live': 'polite' }), after = h('div', { class: 'th-after' });
        const send = h('button', { class: 'primary', text: '送る', disabled: true, onclick: () => go() });
        const rows = st.slots.map(slot => {
          const keys = shuffle([...slot.keys]);
          const btns = keys.map(k => h('button', { type: 'button', class: 'th-key ' + k, 'aria-pressed': 'false', onclick: () => {
            if (busy) return;
            set[slot.id] = k; btns.forEach((b, j) => b.setAttribute('aria-pressed', String(keys[j] === k)));
            send.disabled = st.slots.some(x => !set[x.id]); effect('select');
          } }, h('b', { text: nm(k) }), h('small', { text: tx(ep.keys[k].note) })));
          return h('fieldset', { class: 'th-slot' }, h('legend', { text: slot.label }), ...btns);
        });
        const go = async () => {
          if (busy) return; busy = true; send.disabled = true; tries++;
          const r = simulate(st, set), leaked = r.eveBlind === false || r.proof === false;
          put(route); put(after); hub.set('', ''); goalBox.set('', ''); effect('whoosh');
          for (const li of trace(set, r)) { await wait(320); if (id !== run) return; route.append(li); li.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); effect(li.classList.contains('ok') ? 'card' : 'miss'); }
          await wait(200); if (id !== run) return;
          if (set.body) { hub.set(r.eveBlind ? 'ok' : 'ng', r.eveBlind ? 'のぞけない' : 'のぞかれた'); goalBox.set(r.moriOpen && r.fast ? 'ok' : 'ng', !r.moriOpen ? '× 開かない' : r.fast ? '○ 開いた' : '△ 遅い'); }
          else { hub.set(r.proof ? 'ok' : 'ng', r.proof ? 'まねできない' : 'なりすませる'); goalBox.set(r.proof ? 'ok' : 'ng', r.proof ? '○ ' + tx(A) + 'と分かる' : '× 分からない'); }
          busy = false;
          if (!r.ok) {
            actor.face(leaked ? 'smug' : 'worry'); react(leaked ? 'got' : 'stuck');
            send.textContent = '選び直して送る';  route.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            return;
          }
          if (tries === 1) got++; else missed.push(tx(st.title));
          effect('hit'); actor.face('pout'); react(tries === 1 ? 'first' : 'blocked');
          rows.forEach(x => { x.disabled = true; }); s++; send.hidden = true;
          const next = h('button', { class: 'primary', text: s < ep.stages.length ? '次の小包' : '結果を見る', onclick: show });
          put(after, verdict('ok', '○', '届いた'), h('p', { class: 'why', text: tx(st.fact) }), h('div', { class: 'row' }, next));
          next.focus({ preventScroll: true }); after.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        };
        put(stage, h('div', { class: 'theater' }, top(ep, h('span', { class: 'num', text: `${s + 1} / ${ep.stages.length}` })),
          h('div', { class: 'th-goal' }, h('strong', { text: tx(st.title) }), h('p', { text: tx(st.goal) }), flip && !s ? h('p', { class: 'th-swap', text: ep.swap.note }) : null),
          h('div', { class: 'th-parcel' }, h('div', { class: 'th-visitor', 'data-tag': actor.name() }, actor.el, talk), h('div', { class: 'th-bench' }, way, ...rows, h('div', { class: 'row' }, send), route)), after));
        toTop();
      };
      show();
    }

    function finish(ep, got, of, sec, weak, names) {
      const rec = record(), prev = rec[ep.id], better = prev && got > prev.best;
      rec[ep.id] = { best: Math.max(prev?.best || 0, got), of, n: (prev?.n || 0) + 1, sec, weak }; save();
      const actor = hiyori(got === of ? 'praise' : ep.end.face), qs = ep.related.map(findQuestion).filter(Boolean);
      speakLine(ep.end); effect('sting');
      put(stage, h('div', { class: 'theater' }, top(ep),
        h('div', { class: 'th-end' }, actor.el, h('div', {}, h('div', { class: 'big' }, String(got), h('small', { text: ' / ' + of })),
          h('p', { text: '一回目で正しくできた数' + (better ? `（前の最高は ${prev.best}）` : '') }), names.length ? h('p', { class: 'th-weak', text: '次に気をつける所：' + names.join('、') }) : null, h('p', { class: 'th-take', text: ep.takeaway }), h('p', { class: 'th-line', text: ep.end.text }))),
        h('div', { class: 'row' }, h('button', { class: 'ghost', text: '小劇場へ', onclick: list }), h('button', { class: 'ghost', text: 'もう一度', onclick: () => play(ep) }),
          qs.length ? h('button', { class: 'primary', text: `試験ではこう出る（${qs.length}問）`, onclick: () => { run++; quiz(qs, { again: list, daily: true }); } }) : null)));
      toTop();
    }
    return { list, load, stop: () => { run++; }, next: () => data?.episodes.find(ep => !record()[ep.id]), start: skit };
  }
})();
