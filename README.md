# 2WinChess

Next.js App Router, TypeScript, chess.js and react-chessboard. Developed with Node 24.

Run `npm ci` and `npm run dev`, then open http://localhost:3000.
Run `npm run build` before `npm start` or `npm test`. The Playwright suite uses local Chrome and port 3412.

## Deployment

Push the repository to GitHub and import it in Vercel using the Next.js preset and `npm run build`. No environment variables are needed. The prebuild and predev scripts copy the single-threaded Stockfish 19 lite worker, WASM and GPL license into public/engine. Generated files are ignored by Git.

[Stockfish.js source and build instructions](https://github.com/nmrugg/stockfish.js) · [Engine license](/engine/Copying.txt)

## Scope

The async Repository in src/lib/data.ts stores imported games and solved puzzle IDs in localStorage per browser and origin. Replace its implementation for remote persistence. Sample games are synthetic. History counts results by piece color.

Review analyzes the current position at depth 14 with three variations scored for the side to move. Missing assets or a timeout show unranked legal moves. Move labels and the miss puzzle are curated examples. Automatic game grading and puzzle extraction are future work.

