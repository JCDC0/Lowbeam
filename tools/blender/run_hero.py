"""
Makes player cars from their scripts without Blender's window, each in a namespace of its own:

  blender --background --factory-startup --python tools/blender/run_hero.py -- hachi senko suzaku

then smooth_car.py with --most=13000 on what they wrote (hachi_1600, senko_rs, suzaku_rz).
"""

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))

for car in sys.argv[sys.argv.index('--') + 1:]:
    space = {'__name__': 'hero', '__file__': os.path.join(HERE, f'hero_{car}.py')}
    for script in ('kit.py', 'hero_kit.py', f'hero_{car}.py'):
        with open(os.path.join(HERE, script), encoding='utf-8') as f:
            exec(compile(f.read(), os.path.join(HERE, script), 'exec'), space)
