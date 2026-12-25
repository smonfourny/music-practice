# Third-party data

`public/chords.json` is derived from [tombatossals/chords-db](https://github.com/tombatossals/chords-db), commit `df06fa7b425cf5fd29485ff6591236b3557e3fac`. `scripts/build-chords.ts` removes voicings that fail this project's checks, changes the format, and adds this project's own movable jazz shapes from `scripts/jazz-shapes.ts`. The shapes were written by hand by the project's contributors and submitted under its license; they were later compared with published chord pages, which `scripts/jazz-shapes.ts` names, and nothing was imported from those.

MIT License

Copyright (c) 2016 David Rubert

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

The fonts Manrope and DM Sans are bundled from Fontsource under the SIL Open Font License 1.1.
