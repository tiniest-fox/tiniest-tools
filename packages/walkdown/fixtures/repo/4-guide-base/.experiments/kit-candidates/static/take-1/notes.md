The first pass: flag every exported symbol of atelier, walkdown and stillroom that a script can see might belong in the kit.

It read 250 files and found 1,116 exported symbols, 104 of them the kit's own. Of the 1,012 tool symbols it flagged 295: atelier 155 of 443, walkdown 97 of 397, stillroom 43 of 172. The portable signal (a function or class of five or more lines that imports nothing relative) flagged 221, a name another package also exports flagged 107, and similarity of 0.5 or more flagged 18 against another tool and 2 against the kit.

The similarity signal finds the real duplicates. walkdown's and stillroom's `cli/init.ts` are identical but for the tool's name (similarity 1), and the two pages' term marking (`page/terms.tsx`, `page/marks.tsx`) is the same mechanism. The portable signal is noise: most portable functions are tool logic that just happens to import nothing, such as atelier's control helpers.
