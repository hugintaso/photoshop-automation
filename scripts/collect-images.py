#!/usr/bin/env python3
"""Read an image-search or rename CSV; copy selected inputs without changing originals."""
import argparse
import csv
import re
import shutil
import sys
from collections import defaultdict
from pathlib import Path

IMAGE_EXT = {".png", ".jpg", ".jpeg", ".tif", ".tiff", ".psd"}
NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,119}\Z")
NUM = re.compile(r"[1-9][0-9]{0,2}\Z")

def name(value):
    if (not NAME.fullmatch(value) or
        re.fullmatch(r"CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9]", value, re.I)):
        raise ValueError(f"Unsafe file stem: {value!r}")
    return value

def read_plan(csv_path, root, mode):
    root = root.resolve(strict=True)
    if not root.is_dir():
        raise ValueError("Input must be a folder.")
    files = [p for p in sorted(root.rglob("*") if mode != "rename" else root.iterdir())
             if p.is_file() and not p.is_symlink() and p.resolve().is_relative_to(root)
             and p.suffix.lower() in IMAGE_EXT]
    index = defaultdict(list)
    for p in files:
        index[p.stem.casefold()].append(p)
    headers = {"collect":["page","slot","search_key"], "rename":["old","new"], "search":["search_key"]}[mode]
    copies, seen, errors = [], set(), []
    with csv_path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.reader(stream, strict=True)
        if next(reader, None) != headers:
            raise ValueError(f"Expected CSV header: {','.join(headers)}")
        for line, row in enumerate(reader, 2):
            if not row:
                continue
            if len(row) != len(headers):
                raise ValueError(f"Invalid columns on line {line}.")
            if mode == "collect":
                page, slot, key = [s.strip() for s in row]
                if not NUM.fullmatch(page) or not NUM.fullmatch(slot):
                    raise ValueError(f"Invalid page or slot on line {line}.")
                key = name(key)
                matches = index[key.casefold()]
            elif mode == "rename":
                key, target = map(name, (s.strip() for s in row))
                matches = [p for p in index[key.casefold()] if p.suffix.lower() in {".jpg", ".jpeg"}]
            else:
                key = name(row[0].strip())
                matches = [p for p in files if key.casefold() in p.stem.casefold()]
            if not matches or (mode != "search" and len(matches) != 1):
                errors.append(f"Line {line}: {key}, {len(matches)} matches.")
                continue
            for p in matches:
                ext = p.suffix.lower()
                if mode == "collect":
                    dest = Path(f"P{page}", f"product{slot}{ext}")
                    identity = (page, slot)
                elif mode == "rename":
                    dest = Path(target + ext)
                    identity = target.casefold()
                else:
                    dest = p.relative_to(root)
                    identity = str(dest).casefold()
                if identity in seen:
                    if mode == "search" and (p, dest) in copies:
                        continue
                    errors.append(f"Line {line}: duplicate destination {dest.as_posix()}.")
                    continue
                seen.add(identity)
                copies.append((p, dest))
    if errors:
        raise ValueError("\n".join(errors))
    if not copies:
        raise ValueError("No planned copies.")
    return copies

def execute(plan, root, output):
    if output.is_symlink() or output.resolve().is_relative_to(root.resolve()):
        raise ValueError("Select a new output folder outside the input folder.")
    output.mkdir(exist_ok=False)
    for source, relative in plan:
        dest = output / relative
        dest.parent.mkdir(exist_ok=True, parents=True)
        with source.open("rb") as reader, dest.open("xb") as writer:
            shutil.copyfileobj(reader, writer)

def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("mode", choices=["collect", "search", "rename"])
    cli.add_argument("csv", type=Path)
    cli.add_argument("source", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("--apply", action="store_true", help="Copy files; default only lists the plan.")
    args = cli.parse_args()
    try:
        plan = read_plan(args.csv, args.source, args.mode)
        for source, dest in plan:
            print(f"{source.relative_to(args.source.resolve())} -> {dest.as_posix()}")
        if args.apply:
            execute(plan, args.source, args.output)
        print(f"{len(plan)} files: " + ("copied." if args.apply else "plan only."))
    except (OSError, csv.Error, ValueError) as exc:
        print(exc, file=sys.stderr)
        return 1
    return 0

if __name__ == "__main__":
    sys.exit(main())
