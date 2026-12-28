/** Written by `bun scripts/styles.ts` from styles/. */
export default `import type { House } from 'formhouse'
import type { Dice, StylePlot } from 'formhouse/setting'

// White and pastel hillside village on the Mediterranean: cubic houses stepping up the slope,
// flat roof terraces with parapets, small shuttered windows, outside stairs, pergolas.

function R(n) { return Math.round(n * 1000) / 1000; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

// ---------- geometry kit ----------
function wallLoop(prefix, o, t, surface) {
  var h = t / 2;
  var c = [o[0] + h, o[1] + h, o[2] - h, o[3] - h];
  function w(id, f, to) {
    return { id: prefix + '-' + id, from: [R(f[0]), R(f[1])], to: [R(to[0]), R(to[1])], thickness: t, exterior: true, surface: surface, openings: [] };
  }
  var s = w('s', [c[0], c[1]], [c[2], c[1]]);
  var e = w('e', [c[2], c[1]], [c[2], c[3]]);
  var n = w('n', [c[2], c[3]], [c[0], c[3]]);
  var wv = w('w', [c[0], c[3]], [c[0], c[1]]);
  return { o: o, c: c, t: t, list: [s, e, n, wv], south: s, east: e, north: n, west: wv };
}
function roomOf(id, name, c, floorSurf, wallSurf) {
  return { id: id, name: name, outline: [[R(c[0]), R(c[1])], [R(c[2]), R(c[1])], [R(c[2]), R(c[3])], [R(c[0]), R(c[3])]], floor: floorSurf, walls: wallSurf };
}
// A facade frame: origin in the middle of the outer face, u to the right seen from outside, v < 0 outwards.
function face(o, side) {
  if (side === 'south') return { pos: [(o[0] + o[2]) / 2, o[1]], rot: 0, L: o[2] - o[0] };
  if (side === 'east') return { pos: [o[2], (o[1] + o[3]) / 2], rot: 90, L: o[3] - o[1] };
  if (side === 'north') return { pos: [(o[0] + o[2]) / 2, o[3]], rot: 180, L: o[2] - o[0] };
  return { pos: [o[0], (o[1] + o[3]) / 2], rot: 270, L: o[3] - o[1] };
}
function bx(list, u0, u1, v0, v1, z0, z1, surface) {
  if (u1 - u0 < 0.01 || v1 - v0 < 0.005 || z1 - z0 < 0.01) return;
  list.push({ shape: 'box', size: [R(u1 - u0), R(v1 - v0), R(z1 - z0)], at: [R((u0 + u1) / 2), R((v0 + v1) / 2), R(z0)], surface: surface });
}
function poly(list, pts, v0, v1, surface, hole) {
  var p = { shape: 'outline', outline: pts.map(function (q) { return [R(q[0]), R(q[1])]; }), thick: R(v1 - v0), at: [0, R((v0 + v1) / 2), 0], surface: surface };
  if (hole) p.holes = [hole.map(function (q) { return [R(q[0]), R(q[1])]; })];
  list.push(p);
}
// a frame around a window: board with a hole
function surround(list, u0, u1, z0, z1, m, v0, v1, surface) {
  poly(list, [[u0 - m, z0 - m], [u1 + m, z0 - m], [u1 + m, z1 + m], [u0 - m, z1 + m]], v0, v1, surface,
    [[u0, z0], [u1, z0], [u1, z1], [u0, z1]]);
}
// a brace: bottom segment [b0,b1] at zb, top segment [t0,t1] at zt
function brace(list, b0, b1, zb, t0, t1, zt, v0, v1, surface) {
  if (zt - zb < 0.25) return;
  poly(list, [[b0, zb], [b1, zb], [t1, zt], [t0, zt]], v0, v1, surface);
}
// Pairs of parts that mirror each other across u = 0 become one part with mirror "x".
function compress(parts) {
  function key(p, flip) {
    if (p.shape === 'box' || p.shape === 'sphere' || p.shape === 'cushion' || p.shape === 'cylinder') {
      return p.shape + '|' + p.size.join(',') + '|' + (flip ? -p.at[0] : p.at[0]) + ',' + p.at[1] + ',' + p.at[2] + '|' + p.surface;
    }
    if (p.shape === 'outline') {
      var pts = p.outline.map(function (q) { return (flip ? -q[0] : q[0]) + ':' + q[1]; }).sort().join(';');
      var hs = p.holes ? p.holes[0].map(function (q) { return (flip ? -q[0] : q[0]) + ':' + q[1]; }).sort().join(';') : '';
      return 'o|' + pts + '|' + hs + '|' + p.thick + '|' + p.at[1] + '|' + p.surface;
    }
    return null;
  }
  var idx = {}, used = [], out = [];
  for (var i = 0; i < parts.length; i++) {
    var k = key(parts[i], false);
    if (k !== null) { if (!idx[k]) idx[k] = []; idx[k].push(i); }
  }
  for (var j = 0; j < parts.length; j++) {
    if (used[j]) continue;
    used[j] = true;
    var p = parts[j];
    var k2 = key(p, true);
    var cand = k2 !== null ? idx[k2] : null;
    if (cand) {
      for (var m = 0; m < cand.length; m++) {
        if (!used[cand[m]]) { used[cand[m]] = true; p.mirror = 'x'; break; }
      }
    }
    out.push(p);
  }
  return out;
}
function facadeObject(id, name, f, parts) {
  return { id: id, type: 'custom', name: name, position: [R(f.pos[0]), R(f.pos[1])], rotation: f.rot, parts: compress(parts) };
}

// ---------- the style ----------
// a solid masonry stair as one board: rises from u = us (ground) to u = ue (top, height H)
function stairPts(us, ue, H) {
  var m = Math.max(2, Math.ceil(H / 0.18)), dir = ue > us ? 1 : -1, r = Math.abs(ue - us) / m, hs = H / m;
  var pts = [[us, 0], [ue, 0], [ue, H]];
  for (var i = m - 1; i >= 0; i--) {
    var u = us + dir * i * r;
    pts.push([u, (i + 1) * hs]);
    pts.push([u, i * hs]);
  }
  pts.pop();
  if (dir < 0) pts.reverse();
  return pts;
}

export const room = { wide: [11, 14.5], deep: 17 }

export default function house(plot: StylePlot, dice: Dice): House {
  var D = dice;
  var W = plot.wide, P = plot.deep, sq = plot.at === 'square';
  var nb = function (s) { return plot.edges[s] === 'neighbour'; };
  var t = 0.4;

  var white = D.chance('white', 0.55);
  var wallCol = white ? D.pick('white2', ['#f7f4ec', '#f4f1e8', '#f8f6f0']) : D.pick('pastel', ['#f1dfb8', '#efd3c6', '#dbe5e6', '#f3e3a6', '#e9c9a0', '#e2d9c3', '#f0c9a8', '#d8e3cf']);
  var wallS = 'plaster:' + wallCol;
  var accent = D.pick('accent', ['#2f6fa3', '#1f5f8b', '#3e8a8a', '#4f7f4a', '#2c4f7c', '#a8533a', '#5a8fb3', '#6b8f3f']);
  var trimCol = white ? D.pick('trimw', ['#f7f4ec', '#d6e3ea', '#e9e2d0']) : '#f7f4ec';
  var doorCol = D.chance('doorsame', 0.6) ? accent : D.pick('door', ['wood:#7a5a3c', '#a8533a', '#c9a23a', '#2f6fa3']);
  var terraceS = 'tiles:' + D.pick('terr', ['#c08a64', '#b9774f', '#d1a27a', '#e8e1d2']);
  var stoneS = 'stone:' + D.pick('stone', ['#c9b79a', '#bfae94', '#d2c3a8', '#b3a28a']);
  var roofS = 'rooftiles:' + D.pick('roof', ['#b5653f', '#c0714a', '#a85a3a', '#b86b4a']);

  // hillside: the plot is a terrace that climbs along the lane
  var pe = sq ? D.between('pe', 0.2, 0.6) : clamp(0.25 + 0.5 * (plot.number - 1) + D.between('pej', -0.15, 0.3), 0.2, 2.8);
  var ys = pe > 0.45 ? D.between('ys', 1.1, 1.3) : 0.5;

  var mW = nb('left') ? D.between('gw', 0.15, 0.3) : D.between('yw', 1.3, 2.4);
  var mE = nb('right') ? D.between('ge', 0.15, 0.3) : D.between('ye', 1.3, 2.4);
  var aw = Math.min(W - mW - mE, D.between('aw', 8, 12));
  var slack = W - mW - mE - aw;
  var x0 = mW + slack * (nb('left') ? 0 : nb('right') ? 1 : 0.5), x1 = x0 + aw;
  var fy = D.between('fy', 1.6, 3.2);
  var ad = Math.min(D.between('ad', 7.5, 10.5), P - ys - fy - 1.2);
  var y0 = ys + fy, y1 = y0 + ad;
  var A = [x0, y0, x1, y1];

  // upper block: against the back, full width or to one side
  var full = D.chance('full', 0.2);
  var bSide = D.chance('bside', 0.5) ? 'west' : 'east';
  var bwid = full ? aw : Math.max(4.2, aw - D.between('bcut', 2.6, 4));
  var bdep = Math.max(4.2, ad - D.between('bdep', 2.4, 3.6));
  var B = bSide === 'west' ? [x0, y1 - bdep, x0 + bwid, y1] : [x1 - bwid, y1 - bdep, x1, y1];
  var hut = D.chance('hut', 0.4);
  var bPitched = !hut && D.chance('pitched', 0.5);
  var bRoof = 'hip';

  var h0 = D.between('h0', 2.7, 3.0), h1 = D.between('h1', 2.6, 2.8), h2 = 2.4;
  var par = D.between('par', 0.45, 0.75);
  var hB = bPitched ? h1 : (hut ? h1 + 0.3 : h1 + par), hC = h2 + par;
  var e0 = pe + 0.15, e1 = e0 + h0 + 0.25, e2 = e1 + h1 + 0.25;
  var Z = function (z) { return z - pe; }; // objects on the terrace stand on it

  var floors = [], objects = [], roofs = [], zones = [];
  var la = wallLoop('a', A, t, wallS), lb = wallLoop('b', B, t, wallS);
  floors.push({ id: 'f0', name: 'ground floor', height: R(h0), elevation: R(e0), walls: la.list, rooms: [roomOf('r0', 'living', la.c, 'tiles:#d9c3a5', 'plaster:#f4f1e8')] });

  // terrace over block A, around B
  var ac = la.c, bc = lb.c, tr;
  if (full) tr = [[ac[0], ac[1]], [ac[2], ac[1]], [ac[2], bc[1]], [ac[0], bc[1]]];
  else if (bSide === 'west') tr = [[ac[0], ac[1]], [ac[2], ac[1]], [ac[2], ac[3]], [bc[2], ac[3]], [bc[2], bc[1]], [ac[0], bc[1]]];
  else tr = [[ac[0], ac[1]], [ac[2], ac[1]], [ac[2], bc[1]], [bc[0], bc[1]], [bc[0], ac[3]], [ac[0], ac[3]]];
  tr = tr.map(function (p) { return [R(p[0]), R(p[1])]; });
  floors.push({ id: 'f1', name: 'upper floor', height: R(hB), elevation: R(e1), walls: lb.list, rooms: [roomOf('r1', 'bedrooms', lb.c, 'tiles:#d9c3a5', 'plaster:#f4f1e8')] });
  roofs.push({ id: 'roof-a', type: 'flat', rect: [R(x0), R(y0), R(x1), R(y1)], eaves: R(e0 + h0), pitch: 0, thickness: 0.15, overhang: 0.02, surface: terraceS, items: [] });

  var C = null, lc = null;
  if (hut) {
    var cw = Math.min(2.8, bwid - 1.6), cd = Math.min(2.6, bdep - 1.4);
    var cSide = bSide === 'west' ? (D.chance('cside', 0.6) ? 'west' : 'east') : (D.chance('cside', 0.6) ? 'east' : 'west');
    var cFront = D.chance('cfront', 0.4);
    var cy0 = cFront ? B[1] : B[3] - cd;
    C = cSide === 'west' ? [B[0], cy0, B[0] + cw, cy0 + cd] : [B[2] - cw, cy0, B[2], cy0 + cd];
    lc = wallLoop('c', C, 0.3, wallS);
    var cc = lc.c, bb = lb.c, tr2;
    if (cSide === 'west') tr2 = [[bb[0], bb[1]], [bb[2], bb[1]], [bb[2], bb[3]], [cc[2], bb[3]], [cc[2], cc[1]], [bb[0], cc[1]]];
    else tr2 = [[bb[0], bb[1]], [bb[2], bb[1]], [bb[2], cc[1]], [cc[0], cc[1]], [cc[0], bb[3]], [bb[0], bb[3]]];
    floors.push({ id: 'f2', name: 'roof', height: R(hC), elevation: R(e2), walls: lc.list, rooms: [roomOf('r2', 'stair house', lc.c, 'tiles:#d9c3a5', 'plaster:#f4f1e8')] });
    roofs.push({ id: 'roof-b', type: 'flat', rect: [R(B[0]), R(B[1]), R(B[2]), R(B[3])], eaves: R(e1 + h1), pitch: 0, thickness: 0.15, overhang: 0.02, surface: terraceS, items: [] });
    roofs.push({ id: 'roof-c', type: 'flat', rect: [R(C[0]), R(C[1]), R(C[2]), R(C[3])], eaves: R(e2 + h2), pitch: 0, thickness: 0.2, overhang: 0.05, surface: wallS, items: [{ id: 'chimney', type: 'chimney', position: [R((C[0] + C[2]) / 2), R((C[1] + C[3]) / 2)], size: [0.45, 0.45], surface: wallS }] });
  } else {
    roofs.push({ id: 'roof-b', type: bPitched ? bRoof : 'flat', ridge: 'x', fall: 'south', rect: [R(B[0]), R(B[1]), R(B[2]), R(B[3])], eaves: R(e1 + h1), pitch: bPitched ? R(bRoof === 'shed' ? D.between('bp', 12, 17) : D.between('bp', 18, 24)) : 0, thickness: bPitched ? 0.2 : 0.2, overhang: bPitched ? 0.3 : 0.02, surface: bPitched ? roofS : terraceS,
      items: [{ id: 'chimney', type: 'chimney', position: [R(B[0] + bwid * D.between('chx', 0.25, 0.75)), R(B[1] + bdep * 0.6)], size: [0.45, 0.45], surface: wallS }] });
  }

  // ---- openings and what hangs on the walls ----
  var win = { w: D.between('ww', 0.6, 0.85), h: D.between('wh', 0.85, 1.15), sill: D.between('ws', 0.95, 1.1) };
  var surround = D.chance('surround', white ? 0.55 : 0.8);
  var surCol = white ? accent : trimCol;
  function openingsOn(loopx, rect, side, fl, us, kinds, parts, zBase, h) {
    var f = face(rect, side), hL = f.L / 2, wall = loopx[side];
    for (var i = 0; i < us.length; i++) {
      var kind = kinds[i], u = us[i];
      var w = kind === 'door' ? 0.95 : kind === 'glass' ? 1.1 : win.w;
      var oh = kind === 'door' || kind === 'glass' ? 2.1 : win.h;
      var sill = kind === 'door' || kind === 'glass' ? 0 : win.sill;
      u = clamp(u, -hL + 0.45 + w / 2, hL - 0.45 - w / 2);
      if (hL - 0.45 - w / 2 < -hL + 0.45 + w / 2) continue;
      var op = { id: fl + '-' + side[0] + i, type: kind === 'door' ? 'door' : kind === 'glass' ? 'door' : 'window', at: R(u + hL - t / 2 * (loopx.t / t)), width: R(w), height: R(oh), sill: R(sill), surface: kind === 'door' || kind === 'glass' ? doorCol : trimCol, panes: kind === 'glass' ? 2 : 2 };
      op.at = R(u + hL - loopx.t / 2);
      if (kind === 'window') op.shutters = accent;
      var clash = false;
      for (var j = 0; j < wall.openings.length; j++) if (Math.abs(wall.openings[j].at - op.at) < (wall.openings[j].width + w) / 2 + 0.3) clash = true;
      if (clash) continue;
      wall.openings.push(op);
      if (parts && surround) {
        var z0 = zBase + sill, z1 = zBase + sill + oh;
        if (kind === 'window') poly(parts, [[u - w / 2 - 0.12, z0 - 0.12], [u + w / 2 + 0.12, z0 - 0.12], [u + w / 2 + 0.12, z1 + 0.12], [u - w / 2 - 0.12, z1 + 0.12]], -0.03, 0.012, surCol, [[u - w / 2, z0], [u + w / 2, z0], [u + w / 2, z1], [u - w / 2, z1]]);
        else bx(parts, u - w / 2 - 0.14, u + w / 2 + 0.14, -0.03, 0.012, z1, z1 + 0.14, surCol);
      }
      if (parts && kind === 'window' && D.chance('sill' + op.id, 0.6)) bx(parts, u - w / 2 - 0.06, u + w / 2 + 0.06, -0.08, 0.012, zBase + sill - 0.06, zBase + sill, trimCol);
    }
  }
  // side stair from the terrace ground up to the roof terrace of A
  var stairSide = null;
  if (!nb('right') && x0 + aw + 1.2 < W - 0.1 && D.chance('sidestair', 0.7)) stairSide = 'east';
  else if (!nb('left') && x0 > 1.2 && D.chance('sidestair2', 0.7)) stairSide = 'west';

  var dU0 = D.between('doorU', -0.25, 0.25);
  var sides = ['south', 'east', 'north', 'west'];
  for (var s = 0; s < 4; s++) {
    var sd = sides[s], f = face(A, sd), hL = f.L / 2, parts = [];
    var zb = Z(e0);
    var wr = (sd === 'south' || sd === 'north') ? 0.05 : 0, baseS = 'plaster:' + D.pick('base', ['#b8b2a6', '#9fb0b8', '#c7b79a']);
    if (sd === 'south') {
      var dU = D.between('doorU', -0.25, 0.25) * hL;
      bx(parts, -hL - wr, dU - 0.55, -0.05, 0.012, 0, 0.35, baseS);
      bx(parts, dU + 0.55, hL + wr, -0.05, 0.012, 0, 0.35, baseS);
    } else bx(parts, -hL - wr, hL + wr, -0.05, 0.012, 0, 0.35, baseS);
    if (sd === 'south') {
      var du = dU;
      var us = [du], kinds = ['door'];
      // windows every 1.5 m along the street side, a second door now and then
      var step = D.between('wstep', 1.35, 1.7);
      for (var wi = 1; wi < 6; wi++) {
        var kd = 'window';
        if (du + wi * step < hL - 0.5) { us.push(du + wi * step); kinds.push(kd); }
        if (du - wi * step > -hL + 0.5) { us.push(du - wi * step); kinds.push('window'); }
      }
      openingsOn(la, A, sd, 'a', us, kinds, parts, zb, h0);
      // a whitewashed bench beside the door, with a vine above it
      var bs = du + (du < 0 ? 1 : -1) * 1.15, be = bs + (du < 0 ? 1 : -1) * 1.5;
      if (Math.max(bs, be) < hL - 0.2 && Math.min(bs, be) > -hL + 0.2) {
        bx(parts, Math.min(bs, be), Math.max(bs, be), -0.45, -0.05, 0, 0.45, wallS);
        parts.push({ shape: 'cushion', size: [R(Math.abs(be - bs) + 0.6), 0.3, 0.35], at: [R((bs + be) / 2), -0.2, R(Z(e0 + h0) - 0.55)], surface: '#4f7a3a' });
        parts.push({ shape: 'cushion', size: [R(Math.abs(be - bs) * 0.6), 0.32, 0.22], at: [R((bs + be) / 2), -0.24, R(Z(e0 + h0) - 0.48)], surface: D.pick('vinec', ['#c2397a', '#d14d8f', '#e07a3a', '#f0e6f0']) });
      }
      // a low step and pots by the door
      bx(parts, du - 0.7, du + 0.7, -0.4, -0.05, 0, 0.15, stoneS);
      for (var pi = 0; pi < 2; pi++) {
        var pu = du + (pi ? 1 : -1) * 0.85;
        parts.push({ shape: 'body', sections: [[0, 0.3, 0.3], [0.3, 0.38, 0.38], [0.42, 0.34, 0.34]], at: [R(pu), -0.35, 0.0], surface: '#b8653f' });
        parts.push({ shape: 'sphere', size: [0.5, 0.5, 0.55], at: [R(pu), -0.35, 0.35], surface: pi ? '#4f7a3a' : '#5d8a3c' });
      }
    } else if (sd === 'north') openingsOn(la, A, sd, 'a', [-hL * 0.4, hL * 0.4], ['window', 'window'], parts, zb, h0);
    else if (sd !== stairSide && !nb(sd === 'east' ? 'right' : 'left')) openingsOn(la, A, sd, 'a', [0], ['window'], parts, zb, h0);
    if (sd === stairSide) {
      // stair along the side wall, from the back up to the terrace at the front
      var H = Z(e1) - 0.02;
      var m = Math.ceil(H / 0.18), run = m * 0.27;
      if (run < f.L - 0.8) {
        var top = sd === 'east' ? -hL + 0.1 : hL - 0.1;
        var bot = sd === 'east' ? top + run : top - run;
        poly(parts, stairPts(bot, top, H), -0.95, 0.012, wallS);
        var lo = Math.min(top, bot), hi = Math.max(top, bot);
        poly(parts, sd === 'east' ? [[hi, 0], [hi, 0.9], [lo, H + 0.9], [lo, H]] : [[lo, 0], [lo, 0.9], [hi, H + 0.9], [hi, H]], -1.05, -0.9, wallS);
      }
    }
    // white parapet along the open edges of the roof terrace
    var zA = Z(e0 + h0), pz0 = zA - 0.12, pz1 = zA + 0.15 + par * 0.95;
    var cyA = (y0 + y1) / 2, cxA = (x0 + x1) / 2;
    var flushW = full || bSide === 'west', flushE = full || bSide === 'east';
    var cut = 1.25;
    if (sd === 'south') bx(parts, -hL - 0.06, hL + 0.06, -0.16, 0.012, pz0, pz1, wallS);
    else if (sd === 'east') {
      var ue = flushE ? B[1] - cyA : hL;
      bx(parts, -hL + (stairSide === 'east' ? cut : 0), ue, -0.16, 0.012, pz0, pz1, wallS);
    } else if (sd === 'west') {
      var uw = flushW ? cyA - B[1] : -hL;
      bx(parts, uw, hL - (stairSide === 'west' ? cut : 0), -0.16, 0.012, pz0, pz1, wallS);
    } else if (!full) {
      if (bSide === 'west') bx(parts, cxA - x1 - 0.06, cxA - B[2], -0.16, 0.012, pz0, pz1, wallS);
      else bx(parts, cxA - B[0], cxA - x0 + 0.06, -0.16, 0.012, pz0, pz1, wallS);
    }
    if (sd === 'south') {
      // terrace life on the flat roof: a pergola with vines, or pots
      var zr = zA + 0.15, tDepth = B[1] - y0 - 1.0;
      if (tDepth > 1.6 && D.chance('pergola', 0.55)) {
        var pw = Math.min(aw - 1.4, D.between('pgw', 2.8, 4.2)), pd = Math.min(tDepth - 0.3, 2.4);
        var pu = D.between('pgu', -0.3, 0.3) * (aw - pw - 1.2), wood = 'wood:#8a6a48', v0 = 0.75;
        for (var q = 0; q < 2; q++) bx(parts, pu - pw / 2 + (q ? pw - 0.12 : 0), pu - pw / 2 + (q ? pw : 0.12), v0, v0 + 0.12, zr, zr + 2.3, wood);
        bx(parts, pu - pw / 2 - 0.1, pu + pw / 2 + 0.1, v0, v0 + 0.12, zr + 2.3, zr + 2.45, wood);
        for (var sl = 0; sl < 6; sl++) bx(parts, pu - pw / 2 + sl * (pw - 0.1) / 5, pu - pw / 2 + sl * (pw - 0.1) / 5 + 0.08, v0, v0 + pd, zr + 2.45, zr + 2.55, wood);
        parts.push({ shape: 'cushion', size: [R(pw * 0.7), R(pd * 0.8), 0.25], at: [R(pu - pw * 0.1), R(v0 + pd / 2), R(zr + 2.5)], surface: D.pick('vine', ['#5d8a3c', '#6f9a45', '#4f7a3a']) });
        parts.push({ shape: 'box', size: [1.0, 0.7, 0.04], at: [R(pu), R(v0 + pd / 2), R(zr + 0.72)], round: 0.02, surface: 'wood:#8a6a48' });
        parts.push({ shape: 'cylinder', size: [0.08, 0.08, 0.72], at: [R(pu), R(v0 + pd / 2), R(zr)], surface: '#3d3c3c' });
      } else if (tDepth > 0.8) {
        for (var kq = 0; kq < 3; kq++) {
          var px = (kq - 1) * 1.1 + D.between('potu', -1, 1);
          parts.push({ shape: 'body', sections: [[0, 0.32, 0.32], [0.35, 0.42, 0.42], [0.45, 0.38, 0.38]], at: [R(px), 0.95, R(zr)], surface: '#b8653f' });
          parts.push({ shape: 'sphere', size: [0.6, 0.6, 0.7], at: [R(px), 0.95, R(zr + 0.4)], surface: D.pick('potp' + kq, ['#5d8a3c', '#c2397a', '#4f7a3a', '#d9534f']) });
        }
      }
    }
    objects.push(facadeObject('wall-a-' + sd, 'ground floor, ' + sd, f, parts));
  }
  // upper block: windows, a glass door to the terrace, a parapet if flat
  for (var s2 = 0; s2 < 4; s2++) {
    var sd2 = sides[s2], f2 = face(B, sd2), hL2 = f2.L / 2;
    var exposed = sd2 === 'south' || sd2 === 'north' || (sd2 === 'east' ? !nb('right') || (!full && bSide === 'west') : !nb('left') || (!full && bSide === 'east'));
    if (!exposed) continue;
    var us2 = sd2 === 'south' ? [-hL2 * 0.45, hL2 * 0.45] : sd2 === 'north' ? [0] : [0];
    var kinds2 = sd2 === 'south' ? (D.chance('glassL', 0.5) ? ['glass', 'window'] : ['window', 'glass']) : ['window'];
    if (sd2 === 'south' && hL2 > 3.2) { us2.push(0); kinds2.push('window'); }
    openingsOn(lb, B, sd2, 'b', us2, kinds2, null, 0, h1);
  }
  if (C) {
    lc.south.openings.push({ id: 'c-door', type: 'door', at: R((C[2] - C[0]) / 2 - 0.15), width: 0.85, height: 2.0, sill: 0, surface: doorCol });
  }

  // ---- the plot: retaining wall with a stair from the lane ----
  zones.push({ id: 'terrace-ground', name: 'terrace', outline: [[0, R(ys)], [R(W), R(ys)], [R(W), R(P)], [0, R(P)]], surface: stoneS, elevation: R(pe) });
  zones.push({ id: 'step-path', name: 'path', outline: [[0, 0], [R(W), 0], [R(W), R(ys)], [0, R(ys)]], surface: 'paving:#c9bfae' });
  if (pe > 0.25) {
    var sp = [];
    var mm = Math.ceil(pe / 0.17), run2 = mm * 0.3;
    var doorX = (x0 + x1) / 2;
    var fromEast = doorX < W / 2;
    var topX = fromEast ? Math.max(0.3, doorX - 1.0) : Math.min(W - 0.3, doorX + 1.0);
    var botX = fromEast ? topX + run2 : topX - run2;
    if (botX > 0.2 && botX < W - 0.2) {
      var depthS = ys - 0.12;
      poly(sp, stairPts(botX - W / 2, topX - W / 2, pe), -depthS / 2, depthS / 2, stoneS);
      var lo2 = Math.min(topX, botX) - W / 2, hi2 = Math.max(topX, botX) - W / 2;
      poly(sp, fromEast ? [[hi2, 0], [hi2, 0.85], [lo2, pe + 0.85], [lo2, pe]] : [[lo2, 0], [lo2, 0.85], [hi2, pe + 0.85], [hi2, pe]], -depthS / 2 - 0.12, -depthS / 2, wallS);
      objects.push({ id: 'lane-stair', type: 'custom', name: 'stair from the lane', position: [R(W / 2), R(ys / 2)], rotation: 0, parts: sp });
    }
  }
  // a whitewashed wall with pots along the edge of the terrace, open where the stair arrives
  if (pe > 0.35) {
    var gwp = [], gap0 = -99, gap1 = -99;
    if (typeof topX === 'number') { gap0 = Math.min(topX, (x0 + x1) / 2) - 0.7 - W / 2; gap1 = Math.max(topX, (x0 + x1) / 2) + 0.7 - W / 2; }
    var segs = [[-W / 2 + 0.05, gap0], [gap1, W / 2 - 0.05]];
    if (gap0 < -50) segs = [[-W / 2 + 0.05, W / 2 - 0.05]];
    for (var gi = 0; gi < segs.length; gi++) {
      var g0 = Math.max(-W / 2 + 0.05, segs[gi][0]), g1 = Math.min(W / 2 - 0.05, segs[gi][1]);
      if (g1 - g0 < 0.6) continue;
      bx(gwp, g0, g1, -0.1, 0.12, 0, 0.6, wallS);
      for (var pp = g0 + 0.5; pp < g1 - 0.3; pp += D.between('potstep' + gi, 1.6, 2.4)) {
        gwp.push({ shape: 'body', sections: [[0, 0.24, 0.24], [0.26, 0.32, 0.32]], at: [R(pp), 0.01, 0.6], surface: '#b8653f' });
        gwp.push({ shape: 'sphere', size: [0.42, 0.42, 0.4], at: [R(pp), 0.01, 0.82], surface: D.pick('gwf' + gi + Math.round(pp), ['#c2397a', '#d9534f', '#5d8a3c', '#e07a3a']) });
      }
    }
    if (gwp.length) objects.push({ id: 'terrace-wall', type: 'custom', name: 'garden wall with pots', position: [R(W / 2), R(ys + 0.15)], rotation: 0, parts: gwp });
  }
  // plants: bougainvillea by the house, a cypress or olive behind
  var bx0 = stairSide === 'west' ? x1 + 0.7 : x0 - 0.7;
  if (bx0 > 0.6 && bx0 < W - 0.6 && !(nb('left') && bx0 < x0) && !(nb('right') && bx0 > x1)) objects.push({ id: 'bougainvillea', type: 'bush', position: [R(bx0), R(y0 + 0.8)], rotation: 0, size: [1.2, 1.2, 2.2], surface: '#4f7a3a', accent: D.pick('bougc', ['#c2397a', '#d14d8f', '#b02f6a', '#e07a3a']) });
  else objects.push({ id: 'bougainvillea', type: 'bush', position: [R(dU0 < 0 ? x1 - 0.65 : x0 + 0.65), R(y0 - 0.8)], rotation: 0, size: [1.0, 0.9, 1.6], surface: '#4f7a3a', accent: D.pick('bougc', ['#c2397a', '#d14d8f', '#b02f6a', '#e07a3a']) });
  var back = P - y1;
  if (back > 2.2) {
    if (D.chance('cypress', 0.5)) objects.push({ id: 'cypress', type: 'conifer', position: [R(D.between('cyx', 1, W - 1)), R(y1 + back * 0.55)], rotation: 0, size: [1.1, 1.1, R(D.between('cyh', 5, 7.5))], surface: '#3f5a35' });
    else objects.push({ id: 'olive', type: 'tree', position: [R(D.between('olx', 1.5, W - 1.5)), R(y1 + Math.max(1.2, back * 0.55))], rotation: 0, size: [3, 3, 3.6], surface: '#8a9a6a' });
  }

  return {
    version: 1,
    name: 'Hillside house ' + plot.id,
    scene: { time: 'day', season: 'summer', snowfall: false, ground: 'gravel', plot: [0, 0, R(W), R(P)], zones: zones },
    materials: {},
    floors: floors,
    roofs: roofs,
    objects: objects
  };
}
`
