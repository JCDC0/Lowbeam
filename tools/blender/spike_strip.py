"""
A police spike strip laid across a lane, made to be seen and feared at 200 km/h: three rows of
hollow steel spikes 9 cm high on black rubber links that zigzag across the road, tied to each other
by cross links, between two end boxes banded in reflecting red and white with a small red lamp on
top, a cable running off to the side.

  blender --background --factory-startup --python tools/blender/spike_strip.py

4.0 m wide across the road and 1.7 m along it, under 1,200 triangles, no colliders, no lights. The
game stretches it across the gap (`STRIP_LENGTH` in src/police/pursuit-view.js) and blinks the
material `lamp`.
"""

import os

HERE = os.path.dirname(os.path.abspath(__file__))
exec(compile(open(os.path.join(HERE, 'places_kit.py'), encoding='utf-8').read(), 'places_kit.py', 'exec'))

RUBBER = mat('rubber', 0x121314)
STEEL = mat('steel', 0xd4dbe2)
RED = mat('reflect-red', 0xd81c14, emissive=True)
WHITE = mat('reflect-white', 0xe4e8ea, emissive=True)
LAMP = mat('lamp', 0xff2014, emissive=True)

LINKS = 8
X0, X1 = -1.72, 1.72
ZIG = 0.09
STEP = (X1 - X0) / LINKS


def spike(x, z, lean):
    """A three-sided steel tube cut off at a slant, dark inside."""
    ring = []
    for k in range(3):
        a = 2 * math.pi * k / 3 + 0.5
        ring.append((math.cos(a), math.sin(a)))
    lo = [(x + 0.034 * c, 0.03, z + 0.034 * s) for c, s in ring]
    hi = [(x + lean + 0.015 * c, 0.09 - (0.026 if k == 0 else 0), z + 0.015 * s) for k, (c, s) in enumerate(ring)]
    shell('spike', STEEL, [[lo[k], lo[(k + 1) % 3], hi[(k + 1) % 3], hi[k]] for k in range(3)])
    shell('spike-hole', RUBBER, [hi], (x, 0, z))


for row, z0 in enumerate((-0.6, 0.0, 0.6)):
    for i in range(LINKS):
        a = (X0 + i * STEP, 0.016, z0 + (ZIG if (i + row) % 2 else -ZIG))
        b = (X0 + (i + 1) * STEP, 0.016, z0 + (-ZIG if (i + row) % 2 else ZIG))
        beam(f'link{row}{i}', RUBBER, a, b, 0.085, 0.032, ends=False)
        for t, lean in ((0.18, -0.014), (0.5, 0.01), (0.82, 0.014)):
            spike(a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t, lean)
for i in range(0, LINKS + 1, 2):
    for z0 in (-0.3, 0.3):
        beam(f'tie{i}{z0}', RUBBER, (X0 + i * STEP, 0.012, z0 - 0.3), (X0 + i * STEP, 0.012, z0 + 0.3), 0.05, 0.022, ends=False)

for side in (-1, 1):
    x = side * 1.86
    for k in range(5):
        box(f'box{side}{k}', WHITE if k % 2 else RED, x, 0, -0.68 + k * 0.34, 0.28, 0.15, 0.34)
    box(f'lamp-foot{side}', RUBBER, x, 0.15, 0, 0.14, 0.03, 0.14)
    cylinder(f'lamp{side}', LAMP, x, 0.18, 0, 0.05, 0.07, 6)
cable = [(2.0, 0.02, 0.5), (2.25, 0.02, 0.72), (2.42, 0.02, 0.5), (2.62, 0.02, 0.62)]
for a, b in zip(cable, cable[1:]):
    beam('cable', RUBBER, a, b, 0.03, ends=False)

save('spike_strip', eye=(-2.6, 1.5, 3.4), look=(0, 0, 0))
