# The people of the streets

The bodies, the clothes and the moves come from the [Microsoft Rocketbox Avatar Library](https://github.com/microsoft/Microsoft-Rocketbox) (MIT, © 2020 Microsoft, [license](../../deck/people/LICENSE.txt)). The library is 4 GB, so take only the files that `cast.js` and `moves.js` name: for each body the FBX file and the two colour pictures below `Assets/Avatars`, for each move the two clips below `Assets/Animations`. Keep their paths.

```sh
# 1. read bodies and clips with Blender, in the background. names are those of the library.
blender -b -noaudio --python-exit-code 3 -P scene/people/read.py -- <library> <work> Male_Adult_01 m_walk_neutral
# 2. make deck/people, in half a minute.
bun install --cwd scene && bun scene/people/bake.mjs <library> <work>
```

- `cast.js` says which bodies come along, how long their hair may be and which parts of their clothes can take another colour.
- `moves.js` says what they can do.
- `bake.mjs` brings every body into three levels of about 2,800, 700 and 180 triangles, one picture of 576 by 384 points and the four skeletons of the library into two. Hair becomes strips with a picture of strands. A pose is a turn for each of 26 bones.

`deck/bodies.js` puts all of it on the graphics card, `deck/people.js` draws it.

We also looked at MakeHuman and the motion library of Carnegie Mellon University. MakeHuman's own bodies are free of rights, but they come without clothes, and most of the clothes that others made for it are not. The motions of CMU are free to use, but they need a new skeleton and much cleaning, and few of them show what people do in a street. Rocketbox has bodies, clothes and moves on one skeleton.
