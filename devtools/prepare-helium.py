#!/usr/bin/env python3
import pathlib
import re
import subprocess
import sys

checkout = pathlib.Path(sys.argv[1]).resolve()
helium = pathlib.Path(sys.argv[2]).resolve()
output = pathlib.Path(sys.argv[3]).resolve()
pin = '42bc6558925c5c9a07b01437bbdd6c7e577680b2'
if subprocess.check_output(['git', '-C', str(helium), 'rev-parse', 'HEAD'], text=True).strip() != pin:
    raise SystemExit('Wrong Helium revision')
if subprocess.check_output(['git', '-C', str(helium), 'status', '--porcelain'], text=True).strip():
    raise SystemExit('Use a clean Helium checkout')
prefix = 'third_party/devtools-frontend/src/'
paths = (
    'patches/ungoogled-chromium/block-requests.patch',
    'patches/helium/core/keyboard-shortcuts.patch',
    'patches/helium/ui/remove-devtools-annoyances.patch',
)
sections = []
for name in paths:
    content = (helium / name).read_text()
    for part in re.split(r'(?m)(?=^--- (?:a/|/dev/null))', content):
        if part.startswith('--- a/' + prefix):
            sections.append(part.replace('a/' + prefix, 'a/').replace('b/' + prefix, 'b/'))
if len(sections) != 8:
    raise SystemExit('Unexpected Helium frontend patch inventory')
patch = output / 'helium-frontend.patch'
patch.write_text(''.join(sections))
subprocess.run(['git', '-C', str(checkout), 'apply', '--check', str(patch)], check=True)
subprocess.run(['git', '-C', str(checkout), 'apply', str(patch)], check=True)
files = [
    line.removeprefix(prefix)
    for line in (helium / 'domain_substitution.list').read_text().splitlines()
    if line.startswith(prefix)
]
if len(files) != 1143 or not all((checkout / f).is_file() and (checkout / f).resolve().is_relative_to(checkout) for f in files):
    raise SystemExit('Unexpected Helium frontend domain substitution list')
listing = output / 'helium-domsub.list'
listing.write_text('\n'.join(files) + '\n')
subprocess.run([
    sys.executable, str(helium / 'utils/domain_substitution.py'), 'apply',
    '-r', str(helium / 'domain_regex.list'), '-f', str(listing),
    '-c', str(output / 'helium-domsub-cache.tar.gz'), str(checkout),
], check=True)
