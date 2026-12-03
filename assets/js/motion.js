// 高校物理攻略 — 動きのシミュレータ（v0.4：単振り子の厳密計算 追加）
// 教科書では見られない、Web の優位性は「動き」そのもの。
// このファイルは物理の計算だけをする。描画は projectile.html 側。
// ループ再生：ボールが画面外に出るか、地面に戻ったら、最初から始める。
// g = 9.8 m/s^2、空気抵抗なし。
const G = 9.8;

function deg2rad(d) { return (d * Math.PI) / 180; }

// t 秒後の位置・速度。v0: m/s、angleDeg: 水平からの角度（90°で真上）。
function projectileAt(v0, angleDeg, t) {
  const a = deg2rad(angleDeg);
  const vx = v0 * Math.cos(a);
  const vy0 = v0 * Math.sin(a);
  return {
    x: vx * t,
    y: vy0 * t - 0.5 * G * t * t,
    vx,
    vy: vy0 - G * t,
    t,
  };
}

function maxHeight(v0, angleDeg) {
  const vy0 = v0 * Math.sin(deg2rad(angleDeg));
  return (vy0 * vy0) / (2 * G);
}

function range(v0, angleDeg) {
  return (v0 * v0 * Math.sin(2 * deg2rad(angleDeg))) / G;
}

function flightTime(v0, angleDeg) {
  return (2 * v0 * Math.sin(deg2rad(angleDeg))) / G;
}

// 軌跡の表を作る（UNIX ツールや JSON 出力と共通の計算）。
function trajectoryTable(v0, angleDeg, dt) {
  const out = [];
  const T = flightTime(v0, angleDeg);
  for (let t = 0; t <= T + 1e-9; t += dt) out.push(projectileAt(v0, angleDeg, t));
  return out;
}

// --- 自由落下・鉛直投げ上げ（v0.2）---
// 自由落下：高さ h0 から初速度 0 で落とす。y は地面からの高さ、vy は上向き正。
function freeFallAt(h0, t) {
  return { y: h0 - 0.5 * G * t * t, vy: -G * t, t };
}
function fallTime(h0) { return Math.sqrt((2 * h0) / G); }
function impactSpeed(h0) { return Math.sqrt(2 * G * h0); }
// 鉛直投げ上げ：地面から初速度 v0 で真上に投げる。projectileAt(v0, 90°, t) と同じ式。
function verticalThrowAt(v0, t) {
  return { y: v0 * t - 0.5 * G * t * t, vy: v0 - G * t, t };
}
function verticalThrowTable(v0, dt) {
  const out = [];
  const T = (2 * v0) / G;
  for (let t = 0; t <= T + 1e-9; t += dt) out.push(verticalThrowAt(v0, t));
  return out;
}
function freeFallTable(h0, dt) {
  const out = [];
  const T = fallTime(h0);
  for (let t = 0; t <= T + 1e-9; t += dt) out.push(freeFallAt(h0, t));
  return out;
}

// --- 単振動（v0.3）---
// ばねの単振動：x = A cos ωt、v = −Aω sin ωt。t=0 で最大の変位、速さ 0。
function shmAt(omega, amplitudeM, t) {
  return { x: amplitudeM * Math.cos(omega * t), v: -amplitudeM * omega * Math.sin(omega * t), t };
}
function shmPeriod(omega) { return (2 * Math.PI) / omega; }
function shmTable(omega, amplitudeM, dt) {
  const out = [];
  const T = shmPeriod(omega);
  for (let t = 0; t <= T + 1e-9; t += dt) out.push(shmAt(omega, amplitudeM, t));
  return out;
}
// 単振り子（小さい振れ角）：θ = θ0 cos ωt、ω = √(g/L)。
function pendulumAt(lengthM, theta0Rad, t, g) {
  const gg = g || G;
  const omega = Math.sqrt(gg / lengthM);
  return { theta: theta0Rad * Math.cos(omega * t), omegaAngular: -theta0Rad * omega * Math.sin(omega * t), omega, t };
}
function pendulumPeriod(lengthM, g) { return 2 * Math.PI * Math.sqrt(lengthM / (g || G)); }

// --- 単振り子（厳密：大きい振れ角でも使える、v0.4）---
// θ'' = −(g/L)·sinθ をそのまま解く。小振幅近似（pendulumAt）との違い自体が教材。
// 周期は第1種完全楕円積分 K(k)（k = sin(θ0/2)）で決まる：
//   T = 4√(L/g)·K(k)、K(k) = π / (2·AGM(1, √(1−k²)))
// AGM（算術幾何平均）は数回で倍精度まで収束する。
function agm(a, b) {
  let x = a, y = b;
  for (let i = 0; i < 100; i++) {
    const xn = (x + y) / 2;
    const yn = Math.sqrt(x * y);
    x = xn; y = yn;
    if (Math.abs(x - y) < 1e-15) break;
  }
  return x;
}
function ellipticK(k) { return Math.PI / (2 * agm(1, Math.sqrt(1 - k * k))); }
// 厳密な周期。θ0 = 0 のときは小振幅近似 T0 と同じになる。
function pendulumExactPeriod(lengthM, theta0Rad, g) {
  const gg = g || G;
  return 4 * Math.sqrt(lengthM / gg) * ellipticK(Math.sin(theta0Rad / 2));
}
// 最下点の速さ：エネルギー保存 √(2gL(1−cosθ0))。
function pendulumBottomSpeed(lengthM, theta0Rad, g) {
  const gg = g || G;
  return Math.sqrt(2 * gg * lengthM * (1 - Math.cos(theta0Rad)));
}
// 1周期分の表。θ = θ0、角速度 0 から RK4 で積分する。
// 刻みは dt 以下になるよう周期を等分するので、最後の点はちょうど t = T で θ = θ0 に戻る。
// 各点：{ t, theta, omegaAngular, v, aT }
//   v  = L·ω（接線方向の速さ、θ が増える向きが正）
//   aT = −g·sinθ（接線方向の加速度）
function pendulumExactTable(lengthM, theta0Rad, dt, g) {
  const gg = g || G;
  const T = pendulumExactPeriod(lengthM, theta0Rad, gg);
  const step = dt && dt > 0 ? dt : T / 720;
  const n = Math.max(1, Math.ceil(T / step));
  const h = T / n;
  const accel = (theta) => -(gg / lengthM) * Math.sin(theta);
  const out = [];
  let theta = theta0Rad;
  let omega = 0;
  const push = (t) => out.push({
    t,
    theta,
    omegaAngular: omega,
    v: lengthM * omega,
    aT: -gg * Math.sin(theta),
  });
  push(0);
  for (let i = 1; i <= n; i++) {
    const k1v = accel(theta); const k1x = omega;
    const k2v = accel(theta + (h / 2) * k1x); const k2x = omega + (h / 2) * k1v;
    const k3v = accel(theta + (h / 2) * k2x); const k3x = omega + (h / 2) * k2v;
    const k4v = accel(theta + h * k3x); const k4x = omega + h * k3v;
    theta += (h / 6) * (k1x + 2 * k2x + 2 * k3x + k4x);
    omega += (h / 6) * (k1v + 2 * k2v + 2 * k3v + k4v);
    push(i * h);
  }
  return out;
}

if (typeof module !== 'undefined') module.exports = { G, projectileAt, maxHeight, range, flightTime, trajectoryTable, freeFallAt, fallTime, impactSpeed, verticalThrowAt, verticalThrowTable, freeFallTable, shmAt, shmPeriod, shmTable, pendulumAt, pendulumPeriod, agm, ellipticK, pendulumExactPeriod, pendulumBottomSpeed, pendulumExactTable };
