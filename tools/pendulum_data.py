#!/usr/bin/env python3
"""UNIX ツール：単振り子（厳密）のデータを計算して JSON / CSV に出す。

使い方:
  python3 tools/pendulum_data.py --theta0-deg 78.5 --dt 0.005
  python3 tools/pendulum_data.py --theta0-deg 150 --out /tmp/pendulum.json
  python3 tools/pendulum_data.py --theta0-deg 90 --out /tmp/pendulum.csv
  python3 tools/pendulum_data.py --check

サイトの motion.js（pendulumExactTable / pendulumExactPeriod）と同じ式
（θ'' = −(g/L)·sinθ を RK4 で積分、周期は AGM で K(k)）を使うので、
UNIX 側で作ったデータと、サイトで見せる動きが一致する。
出力した JSON は、サイトの「データを JSON で出す」と同じ形。
既定値はサイトの単振り子ページと同じ L = 1.0 m、g = 10 m/s²。
"""
import argparse, csv, json, math, sys

# ブリーフ（2026-12-03 検算済み）の値：振幅(°) -> (周期 T [s], 最下点の速さ [m/s])
BRIEF = {
    5: (1.9879, 0.276),
    10: (1.9907, 0.551),
    30: (2.0215, 1.637),
    60: (2.1323, 3.162),
    78.5: (2.2487, 4.002),
    90: (2.3452, 4.472),
    120: (2.7278, 5.477),
    150: (3.5014, 6.109),
}
BRIEF_T0 = 1.9869


def agm(a, b):
    x, y = a, b
    for _ in range(100):
        x, y = (x + y) / 2, math.sqrt(x * y)
        if abs(x - y) < 1e-15:
            break
    return x


def elliptic_k(k):
    return math.pi / (2 * agm(1, math.sqrt(1 - k * k)))


def exact_period(length_m, theta0_rad, g):
    return 4 * math.sqrt(length_m / g) * elliptic_k(math.sin(theta0_rad / 2))


def bottom_speed(length_m, theta0_rad, g):
    return math.sqrt(2 * g * length_m * (1 - math.cos(theta0_rad)))


def exact_table(length_m, theta0_rad, dt, g):
    """motion.js の pendulumExactTable と同じ RK4 積分（刻みは周期を等分）。"""
    period = exact_period(length_m, theta0_rad, g)
    step = dt if dt and dt > 0 else period / 720
    n = max(1, math.ceil(period / step))
    h = period / n

    def accel(theta):
        return -(g / length_m) * math.sin(theta)

    out = []
    theta, omega = theta0_rad, 0.0

    def push(t):
        out.append({
            "t": round(t, 6),
            "theta": round(theta, 8),
            "omegaAngular": round(omega, 8),
            "v": round(length_m * omega, 6),
            "aT": round(-g * math.sin(theta), 6),
        })

    push(0.0)
    for i in range(1, n + 1):
        k1v = accel(theta); k1x = omega
        k2v = accel(theta + (h / 2) * k1x); k2x = omega + (h / 2) * k1v
        k3v = accel(theta + (h / 2) * k2x); k3x = omega + (h / 2) * k2v
        k4v = accel(theta + h * k3x); k4x = omega + h * k3v
        theta += (h / 6) * (k1x + 2 * k2x + 2 * k3x + k4x)
        omega += (h / 6) * (k1v + 2 * k2v + 2 * k3v + k4v)
        push(i * h)
    return out


def check():
    """ブリーフの全数字と一致するか確かめる。"""
    length_m, g = 1.0, 10.0
    t0 = 2 * math.pi * math.sqrt(length_m / g)
    assert round(t0, 4) == BRIEF_T0, t0
    print(f"T0 = {t0:.4f} s（ブリーフ {BRIEF_T0}）")
    for deg, (bt, bv) in BRIEF.items():
        th = math.radians(deg)
        t = exact_period(length_m, th, g)
        v = bottom_speed(length_m, th, g)
        assert round(t, 4) == bt, (deg, t, bt)
        assert round(v, 3) == bv, (deg, v, bv)
        print(f"{deg}°：T = {t:.4f} s（比 {t / t0:.4f}）、v = {v:.3f} m/s — ブリーフと一致")
    print("check OK")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--theta0-deg", type=float, default=78.5)
    ap.add_argument("--length", type=float, default=1.0)
    ap.add_argument("--g", type=float, default=10.0)
    ap.add_argument("--dt", type=float, default=0.005)
    ap.add_argument("--out", default="")
    ap.add_argument("--check", action="store_true", help="ブリーフの数字と一致するか確かめて終わる")
    args = ap.parse_args()
    if args.check:
        check()
        return
    th = math.radians(args.theta0_deg)
    period = exact_period(args.length, th, args.g)
    t0 = 2 * math.pi * math.sqrt(args.length / args.g)
    rows = exact_table(args.length, th, args.dt, args.g)
    data = {
        "mode": "pendulumExact",
        "lengthM": args.length,
        "theta0Deg": args.theta0_deg,
        "g": args.g,
        "periodS": round(period, 6),
        "periodSmallAngleS": round(t0, 6),
        "periodRatio": round(period / t0, 6),
        "bottomSpeedMs": round(bottom_speed(args.length, th, args.g), 6),
        "points": rows,
    }
    if args.out.endswith(".csv"):
        with open(args.out, "w", newline="") as f:
            w = csv.DictWriter(f, fieldnames=["t", "theta", "omegaAngular", "v", "aT"])
            w.writeheader(); w.writerows(rows)
    elif args.out:
        with open(args.out, "w") as f:
            json.dump(data, f, indent=2)
    else:
        json.dump(data, sys.stdout, indent=2)
    print(f"周期 {data['periodS']} s（小振幅近似 {data['periodSmallAngleS']} s、比 {data['periodRatio']}）、"
          f"最下点の速さ {data['bottomSpeedMs']} m/s、{len(rows)} 点", file=sys.stderr)


if __name__ == "__main__":
    main()
