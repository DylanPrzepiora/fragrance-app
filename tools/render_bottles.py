#!/usr/bin/env python3
"""Render the glass bottles in assets/ with Blender's Cycles renderer.

    pip install bpy pillow numpy
    python3 tools/render_bottles.py                       # all six, about 9 minutes on 2 cores
    python3 tools/render_bottles.py --only slab --quick   # fast, rough test

Each shape is rendered twice: once with clear liquid, and once as a mask that shows
where the liquid is. The app tints the masked area with a colour for the main scent.
--quick writes to renders/ only and leaves assets/ alone.
"""

import argparse
import math
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "renders"
SHAPES = ["slab", "cylinder", "cube", "round", "fluted", "shoulder"]
parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
parser.add_argument("--only", choices=SHAPES)
parser.add_argument("--quick", action="store_true")
args = parser.parse_args()
which = [args.only] if args.only else SHAPES
SM, H = (24, 360) if args.quick else (110, 800)
W = H * 2 // 3
OUT.mkdir(exist_ok=True)


def mat(n, f):
    m = bpy.data.materials.new(n)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    o = t.nodes.new("ShaderNodeOutputMaterial")
    f(t, o)
    return m


def pri(col, metal, rough, coat=0):
    def f(t, o):
        b = t.nodes.new("ShaderNodeBsdfPrincipled")
        b.inputs["Base Color"].default_value = (*col, 1)
        b.inputs["Metallic"].default_value = metal
        b.inputs["Roughness"].default_value = rough
        b.inputs["Coat Weight"].default_value = coat
        t.links.new(b.outputs[0], o.inputs[0])

    return f


def gl(ior, col=(1, 1, 1), r=0):
    def f(t, o):
        b = t.nodes.new("ShaderNodeBsdfGlass")
        b.inputs["IOR"].default_value = ior
        b.inputs["Color"].default_value = (*col, 1)
        b.inputs["Roughness"].default_value = r
        t.links.new(b.outputs[0], o.inputs[0])

    return f


def em(c, s=1):
    def f(t, o):
        b = t.nodes.new("ShaderNodeEmission")
        b.inputs[0].default_value = (*c, 1)
        b.inputs[1].default_value = s
        t.links.new(b.outputs[0], o.inputs[0])

    return f


def tube_shader(t, o):
    d = t.nodes.new("ShaderNodeBsdfDiffuse")
    e = t.nodes.new("ShaderNodeEmission")
    m = t.nodes.new("ShaderNodeMixShader")
    d.inputs["Color"].default_value = (0.95, 0.95, 0.95, 1)
    e.inputs[1].default_value = 0.78
    m.inputs[0].default_value = 0.7
    t.links.new(d.outputs[0], m.inputs[1])
    t.links.new(e.outputs[0], m.inputs[2])
    t.links.new(m.outputs[0], o.inputs[0])


def loft(name, prof, m, N=160, flute=None, flip=False):
    # prof: (z, half width, half depth, squareness)
    v = []
    F = []
    for z, a, b, n in prof:
        for i in range(N):
            t = 2 * math.pi * (i + 0.5) / N
            c, s = math.cos(t), math.sin(t)
            k = (abs(c) ** n + abs(s) ** n) ** (-1 / n)
            if flute and flute[1] < z < flute[2]:
                e = min(1, (z - flute[1]) / 0.12, (flute[2] - z) / 0.12)
                k *= 1 - flute[3] * e * (1 - abs(math.sin(t * flute[0] / 2)))
            v.append((a * k * c, b * k * s, z))
    for j in range(len(prof) - 1):
        for i in range(N):
            q = (j * N + i, j * N + (i + 1) % N, (j + 1) * N + (i + 1) % N, (j + 1) * N + i)
            F.append(q[::-1] if flip else q)
    b = tuple(range(N))[::-1]
    tp = tuple((len(prof) - 1) * N + i for i in range(N))
    F += [b[::-1], tp[::-1]] if flip else [b, tp]
    me = bpy.data.meshes.new(name)
    me.from_pydata(v, [], F)
    me.update()
    for p in me.polygons:
        p.use_smooth = len(p.vertices) == 4
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    ob.data.materials.append(m)
    return ob


def rnd(z0, z1, a, b, n, r0, r1, top=None, K=9):
    # solid with rounded lower and upper edges
    o = []
    for i in range(K + 1):
        t = math.pi / 2 * i / K
        o.append((z0 + r0 * (1 - math.cos(t)), a - r0 + r0 * math.sin(t), b - r0 + r0 * math.sin(t), n))
    for i in range(K + 1):
        t = math.pi / 2 * i / K
        o.append((z1 - r1 + r1 * math.sin(t), a - r1 + r1 * math.cos(t), b - r1 + r1 * math.cos(t), n))
    return o


def grid(z, p):  # add rings so fluting and curves stay smooth
    o = [p[0]]
    for q in p[1:]:
        l = o[-1]
        d = q[0] - l[0]
        s = max(1, int(d / 0.06))
        for i in range(1, s + 1):
            o.append(tuple(l[k] + (q[k] - l[k]) * i / s for k in range(4)))
    return o


def area(loc, rot, sx, sy, e, cam=False):
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object
    o.scale = (sx, sy, 1)
    o.data.materials.append(e)
    o.visible_camera = cam
    return o


# name: half width, half depth, squareness, height, wall, floor, corner radii, neck z.., cap
S = {
    "slab": dict(
        a=0.86,
        b=0.36,
        n=9,
        h=2.05,
        w=0.085,
        fl=0.24,
        r=(0.05, 0.09),
        cap=("box", 0.36, 0.27, 0.66, 8, "black"),
        col="steel",
    ),
    "cylinder": dict(
        a=0.6,
        b=0.6,
        n=2,
        h=2.35,
        w=0.075,
        fl=0.26,
        r=(0.06, 0.13),
        cap=("box", 0.4, 0.4, 0.72, 2, "steel"),
        col="steel",
    ),
    "cube": dict(
        a=0.86,
        b=0.6,
        n=7,
        h=1.72,
        w=0.1,
        fl=0.3,
        r=(0.09, 0.16),
        cap=("box", 0.45, 0.45, 0.74, 2.0, "walnut"),
        col="black",
    ),
    "round": dict(
        a=1.0,
        b=0.4,
        n=2.15,
        h=2.15,
        w=0.09,
        fl=0.0,
        r=(0, 0),
        cap=("ball", 0.36, 0.36, 0.68, 2, "gold"),
        col="gold",
        disc=1,
    ),
    "fluted": dict(
        a=0.66,
        b=0.66,
        n=2,
        h=2.1,
        w=0.12,
        fl=0.27,
        r=(0.08, 0.2),
        cap=("box", 0.43, 0.43, 0.6, 2, "gold"),
        col="gold",
        flute=(28, 0.14, 1.86, 0.055),
    ),
    "shoulder": dict(
        a=0.8,
        b=0.42,
        n=5,
        h=2.2,
        w=0.085,
        fl=0.25,
        r=(0.07, 0.0),
        cap=("box", 0.33, 0.33, 0.8, 2, "black"),
        col="gold",
        sh=1,
    ),
}


def outer(s, d=0):
    a, b, n, h = s["a"] - d, s["b"] - d, s["n"], s["h"]
    z0 = s["fl"] if d else 0
    zt = h - (d * 1.0)
    if s.get("disc"):
        R = (h - 0) / 2
        P = []
        K = 48
        for i in range(K + 1):
            t = -math.pi / 2 * 0.80 + (math.pi / 2 * 0.80 + math.pi / 2 * 0.93) * i / K
            P.append(
                (
                    R + (R - d) * math.sin(t) - R * (1 - math.sin(math.pi / 2 * 0.80)) + 0,
                    (a) * math.cos(t),
                    (b) * max(0.22, math.cos(t)) ** 0.55,
                    n,
                )
            )
        return P
    r0, r1 = s["r"]
    if d:
        r0 = max(0.05, r0)
        r1 = max(0.06, r1)
    if s.get("sh"):
        P = rnd(z0, h * 0.66, a, b, n, r0, 0.001)[:-10]
        K = 16
        zz = h * 0.66
        P.append((zz, a, b, n))
        for i in range(1, K + 1):
            t = math.pi / 2 * i / K
            P.append(
                (
                    zz + (zt - zz) * math.sin(t),
                    (0.27 - d * 0.4) + (a - 0.27 + d * 0.4) * math.cos(t),
                    (0.25 - d * 0.4) + (b - 0.25 + d * 0.4) * math.cos(t),
                    n + (2 - n) * math.sin(t),
                )
            )
        return P
    return rnd(z0, zt, a, b, n, r0, r1)


def clip(P, z):
    o = [p for p in P if p[0] < z]
    n = next(p for p in P if p[0] >= z)
    l = o[-1]
    t = (z - l[0]) / (n[0] - l[0])
    o.append(tuple(l[k] + (n[k] - l[k]) * t for k in range(4)))
    return o


for name in which:
    s = S[name]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    G = mat("glass", gl(1.5))
    LQ = mat("liq", gl(1.36))
    BL = mat("bl", em((0, 0, 0), 0))
    WH = mat("wh", em((1, 1, 1), 1))
    TB = mat("tube", tube_shader)
    M = {
        "black": mat("k", pri((0.012, 0.011, 0.013), 0, 0.22, 0.6)),
        "steel": mat("s", pri((0.78, 0.78, 0.8), 1, 0.2)),
        "gold": mat("g", pri((0.86, 0.62, 0.34), 1, 0.2)),
        "walnut": None,
    }

    def wood(t, o):
        b = t.nodes.new("ShaderNodeBsdfPrincipled")
        b.inputs["Roughness"].default_value = 0.42
        w = t.nodes.new("ShaderNodeTexNoise")
        w.inputs["Scale"].default_value = 5
        w.inputs["Detail"].default_value = 8
        w.inputs["Distortion"].default_value = 0.6
        mp = t.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (3.5, 3.5, 0.35)
        tc = t.nodes.new("ShaderNodeTexCoord")
        r = t.nodes.new("ShaderNodeValToRGB")
        r.color_ramp.elements[0].position = 0.3
        r.color_ramp.elements[1].position = 0.72
        r.color_ramp.elements[0].color = (0.05, 0.018, 0.008, 1)
        r.color_ramp.elements[1].color = (0.27, 0.12, 0.05, 1)
        for x, y in (
            (tc.outputs["Object"], mp.inputs[0]),
            (mp.outputs[0], w.inputs[0]),
            (w.outputs[0], r.inputs[0]),
            (r.outputs[0], b.inputs["Base Color"]),
            (b.outputs[0], o.inputs[0]),
        ):
            t.links.new(x, y)

    M["walnut"] = mat("w", wood)
    P = outer(s)
    h = P[-1][0]
    fl = s.get("flute")
    body = loft("body", grid(0, P), G, N=448 if fl else 200, flute=fl)
    I = outer(s, s["w"])
    cav = loft("cav", grid(0, I), G, flip=True)
    z0, z1 = I[0][0], I[-1][0]
    LP = clip(
        [(p[0] - (0.002 if i == 0 else 0), p[1] + 0.003, p[2] + 0.003, p[3]) for i, p in enumerate(I)],
        z0 + (z1 - z0) * (0.8 if not s.get("sh") else 0.72),
    )
    liq = loft("liq", grid(0, LP), LQ)
    lz = LP[-1][0]
    tube = loft("tube", [(z0 + 0.05, 0.032, 0.032, 2), (z1, 0.032, 0.032, 2)], TB, N=32)
    pump = loft("pump", [(z1 - 0.2, 0.075, 0.075, 2), (h, 0.085, 0.085, 2)], TB, N=48)
    c = s["cap"]
    col = loft("col", rnd(h - 0.03, h + 0.13, 0.27, 0.27, 2, 0.012, 0.02), M[s["col"]], N=96)
    if c[0] == "ball":
        R = c[1]
        cap = loft(
            "cap",
            [
                (
                    h
                    + 0.1
                    + R
                    + R * math.sin(-math.pi / 2 * 0.72 + (math.pi / 2 * 1.72) * i / 40) * 1.0
                    - R * 0.05,
                    max(0.002, R * math.cos(-math.pi / 2 * 0.72 + (math.pi / 2 * 1.72) * i / 40)),
                    max(0.002, R * math.cos(-math.pi / 2 * 0.72 + (math.pi / 2 * 1.72) * i / 40)),
                    2,
                )
                for i in range(41)
            ],
            M[c[5]],
            N=128,
        )
        T = h + 0.1 + 2 * R
    else:
        cap = loft("cap", rnd(h + 0.085, h + 0.085 + c[3], c[1], c[2], c[4], 0.025, 0.035), M[c[5]], N=200)
        T = h + 0.085 + c[3]
    cam = bpy.data.cameras.new("c")
    co = bpy.data.objects.new("c", cam)
    sc.collection.objects.link(co)
    sc.camera = co
    cam.lens = 110
    # every bottle is framed on the same base line and scale
    FH = 3.32
    cam.sensor_fit = "VERTICAL"
    cam.sensor_height = 24
    dist = FH * 110 / 24
    zc = FH / 2 - 0.08
    co.location = (0, -dist, zc + 0.42)
    co.rotation_euler = (Vector((0, 0, zc)) - co.location).to_track_quat("-Z", "Y").to_euler()
    # studio: bright wall behind, black cards at the sides to draw the glass edges, softboxes for reflections
    lw = mat("lw", em((1, 1, 1), 1.0))
    sb = mat("sb", em((1, 1, 1), 5))
    sb2 = mat("sb2", em((1, 1, 1), 2.6))
    area((0, 4.2, 1.6), (math.pi / 2, 0, 0), 5.4, 6.4, lw)
    set_ = [
        area((-4.4, -2.2, 2.3), (math.pi / 2, 0, -math.radians(62)), 1.5, 5.2, sb),
        area((4.6, -1.4, 2.0), (math.pi / 2, 0, math.radians(70)), 0.7, 5, sb2),
        area((0, -1, 6), (0, 0, 0), 3.5, 3.5, sb2),
        area(
            (-1.15, -dist - 1.6, zc + 0.7),
            (math.pi / 2, math.radians(9), 0),
            0.62,
            7,
            mat("win", em((1, 1, 1), 4.5)),
        ),
        area(
            (2.6, -6, 3.4), (math.radians(62), 0, math.radians(24)), 2.4, 2.4, mat("fr", em((1, 1, 1), 1.6))
        ),
    ]
    area((0, 0, -0.012), (0, 0, 0), 12, 12, mat("floor", em((1, 1, 1), 0.86)))
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.045, 0.045, 0.05, 1)
    sc.render.engine = "CYCLES"
    cy = sc.cycles
    cy.samples = SM
    cy.use_denoising = True
    cy.max_bounces = 24
    cy.transmission_bounces = 20
    cy.transparent_max_bounces = 16
    cy.caustics_refractive = True
    cy.sample_clamp_indirect = 6
    sc.render.film_transparent = True
    sc.render.resolution_x = W
    sc.render.resolution_y = H
    sc.view_settings.view_transform = "Standard"
    sc.render.image_settings.color_mode = "RGBA"

    def go(tag):
        sc.render.filepath = str(OUT / f"{name}_{tag}.png")
        bpy.ops.render.render(write_still=True)

    go("base")
    # where the liquid shows, seen through the glass, with no lights
    keep = [(o, o.data.materials[0]) for o in bpy.data.objects if o.type == "MESH"]
    for o, m in keep:
        if o.name in ("body", "cav", "liq"):
            continue
        o.data.materials[0] = BL
    liq.data.materials[0] = WH
    w.node_tree.nodes["Background"].inputs[1].default_value = 0
    go("mask")
    print("rendered", name, flush=True)
    if args.quick:
        continue
    i = SHAPES.index(name)
    base = Image.open(OUT / f"{name}_base.png").convert("RGBA")
    base.save(ROOT / f"assets/bottle-{i}.webp", quality=88, method=6)
    base.resize((220, 330), Image.LANCZOS).save(ROOT / f"assets/bottle-{i}-s.webp", quality=86, method=6)
    px = np.asarray(Image.open(OUT / f"{name}_mask.png").convert("RGBA")).astype(float) / 255
    alpha = (np.clip(px[..., :3].mean(-1) * px[..., 3], 0, 1) * 255).astype("uint8")
    mask = (
        Image.merge("LA", (Image.new("L", base.size, 0), Image.fromarray(alpha)))
        .convert("RGBA")
        .resize((400, 600), Image.LANCZOS)
    )
    mask.save(ROOT / f"assets/mask-{i}.webp", quality=60, alpha_quality=80, method=6)
