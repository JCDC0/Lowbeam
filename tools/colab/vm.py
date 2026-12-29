"""Runs on the Colab machine: sets it up once, serves the game, runs look.mjs."""
import os, subprocess, sys

def sh(cmd):
    p = subprocess.Popen(["bash", "-c", "set -eo pipefail; " + cmd], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    for line in p.stdout:
        print(line, end="", flush=True)
    if p.wait():
        sys.exit(f"failed ({p.returncode}): {cmd[:80]}")

if not os.path.exists("/content/ready"):
    sh("""
    curl -fsSL https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb -o /tmp/chrome.deb
    (apt-get update && apt-get install -y /tmp/chrome.deb vulkan-tools) > /tmp/apt.log 2>&1 || { tail -20 /tmp/apt.log; exit 1; }
    v=$(nvidia-smi --query-gpu=driver_version --format=csv,noheader); echo "driver $v"
    curl -fsSL https://us.download.nvidia.com/tesla/$v/NVIDIA-Linux-x86_64-$v.run -o /tmp/nv.run
    rm -rf /tmp/nv; sh /tmp/nv.run --extract-only --target /tmp/nv > /dev/null
    cd /tmp/nv; cp -a lib*.so.$v /usr/lib/x86_64-linux-gnu/; ldconfig
    ln -sf libGLX_nvidia.so.$v /usr/lib/x86_64-linux-gnu/libGLX_nvidia.so.0
    mkdir -p /usr/share/vulkan/icd.d; cp nvidia_icd.json /usr/share/vulkan/icd.d/
    vulkaninfo --summary 2>/dev/null | grep -i devicename
    curl -fsSL https://nodejs.org/dist/latest-v24.x/ | grep -o 'node-v24[0-9.]*-linux-x64.tar.xz' | head -1 > /tmp/node
    curl -fsSL https://nodejs.org/dist/latest-v24.x/$(cat /tmp/node) | tar xJ -C /usr/local --strip-components=1
    mkdir -p /content/pp && cd /content/pp && npm init -y > /dev/null && npm i puppeteer-core 2>&1 | tail -1
    touch /content/ready
    """)
sh("""
rm -rf /content/game && mkdir /content/game && tar xzf /content/src.tgz -C /content/game
cp /content/game/tools/colab/look.mjs /content/pp/
cd /content/game && (node tools/devserver.mjs 8055 > /tmp/serve.log 2>&1 & echo $! > /tmp/serve.pid)
sleep 1; ok=0; (cd /content/pp && node look.mjs /content/page.js) || ok=$?
kill $(cat /tmp/serve.pid) || true
cd /content/game/tools/shots && rm -f *.js && tar czf /content/shots.tgz .
exit $ok
""")
