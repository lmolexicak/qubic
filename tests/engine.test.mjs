import assert from 'node:assert/strict';
import {
  WINNING_LINES,
  TOTAL_CELLS,
  coordToIndex,
  indexToCoord,
  createEmptyBoard,
  validateMove,
  replayMoves,
  coordToLabel
} from '../public/js/qubic-engine.js';
import { getBestMove, evaluateBoard } from '../public/js/bot.js';

function testWinningLinesGeometry() {
  assert.equal(WINNING_LINES.length, 76, 'Musí existovať presne 76 výherných línií');

  const signatures = new Set();
  for (const line of WINNING_LINES) {
    assert.equal(line.length, 4, 'Každá línia musí mať presne 4 políčka');
    const uniqueCells = new Set(line);
    assert.equal(uniqueCells.size, 4, 'Všetky 4 indexy v línii musia byť unikátne');
    for (const idx of line) {
      assert.ok(Number.isInteger(idx) && idx >= 0 && idx < TOTAL_CELLS, 'Index mimo rozsah 0..63');
    }
    const sig = [...line].sort((a, b) => a - b).join(',');
    assert.ok(!signatures.has(sig), `Duplicitná výherná línia: ${sig}`);
    signatures.add(sig);
  }

  assert.equal(signatures.size, 76, 'Všetkých 76 línií musí byť unikátnych');
}

function testStraightAndPlanarWins() {
  const straightMoves = [
    { n: 1, p: 'X', x: 0, y: 2, z: 1 },
    { n: 2, p: 'O', x: 0, y: 0, z: 0 },
    { n: 3, p: 'X', x: 1, y: 2, z: 1 },
    { n: 4, p: 'O', x: 1, y: 0, z: 0 },
    { n: 5, p: 'X', x: 2, y: 2, z: 1 },
    { n: 6, p: 'O', x: 2, y: 0, z: 0 },
    { n: 7, p: 'X', x: 3, y: 2, z: 1 }
  ];
  const straightRes = replayMoves(straightMoves);
  assert.equal(straightRes.winner, 'X');
  assert.deepEqual(straightRes.winningLine, [
    coordToIndex(0, 2, 1),
    coordToIndex(1, 2, 1),
    coordToIndex(2, 2, 1),
    coordToIndex(3, 2, 1)
  ]);

  const planarMoves = [
    { n: 1, p: 'O', x: 3, y: 0, z: 2 },
    { n: 2, p: 'O', x: 2, y: 1, z: 2 },
    { n: 3, p: 'O', x: 1, y: 2, z: 2 },
    { n: 4, p: 'O', x: 0, y: 3, z: 2 }
  ];
  const planarRes = replayMoves(planarMoves);
  assert.equal(planarRes.winner, 'O');
  assert.equal(planarRes.winningLine.length, 4);
}

function testSpace3DDiagonalWin() {
  const diagMoves = [
    { n: 1, p: 'X', x: 0, y: 0, z: 0 },
    { n: 2, p: 'O', x: 1, y: 0, z: 0 },
    { n: 3, p: 'X', x: 1, y: 1, z: 1 },
    { n: 4, p: 'O', x: 2, y: 0, z: 0 },
    { n: 5, p: 'X', x: 2, y: 2, z: 2 },
    { n: 6, p: 'O', x: 3, y: 0, z: 0 },
    { n: 7, p: 'X', x: 3, y: 3, z: 3 }
  ];
  const res = replayMoves(diagMoves);
  assert.equal(res.winner, 'X', 'Priestorová 3D uhlopriečka musí byť rozpoznaná ako výhra');
  assert.deepEqual(res.winningLine, [0, 21, 42, 63]);
}

function testDrawBoard() {
  const layers = [
    ['XOXO', 'OOXO', 'XXOO', 'XOXX'],
    ['OOXX', 'OXOO', 'XOXO', 'OXXO'],
    ['XOXO', 'OOXX', 'OXOO', 'XOOO'],
    ['XXOX', 'XOOO', 'XOXX', 'OXOX']
  ];

  const moves = [];
  let n = 1;
  for (let z = 0; z < 4; z++) {
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        moves.push({ n: n++, p: layers[z][y][x], x, y, z });
      }
    }
  }

  const res = replayMoves(moves);
  assert.equal(res.moveCount, 64);
  assert.equal(res.winner, 'draw', 'Plná hracia plocha bez 4 v rade musí byť remíza');
  assert.equal(res.winningLine, null);
}

function testValidationAndLabels() {
  const board = createEmptyBoard();
  assert.equal(validateMove(board, 1, 2, 0).valid, true);
  assert.equal(validateMove(board, -1, 0, 0).valid, false);
  assert.equal(validateMove(board, 4, 0, 0).valid, false);
  board[coordToIndex(1, 2, 0)] = 'X';
  assert.equal(validateMove(board, 1, 2, 0).valid, false);
  assert.equal(coordToLabel(1, 2, 0), 'P1 · B3');
  assert.deepEqual(indexToCoord(coordToIndex(3, 1, 2)), { x: 3, y: 1, z: 2 });
}

function testBotImmediateWinAndBlock() {
  const winBoard = createEmptyBoard();
  winBoard[coordToIndex(0, 0, 0)] = 'O';
  winBoard[coordToIndex(1, 1, 1)] = 'O';
  winBoard[coordToIndex(2, 2, 2)] = 'O';
  winBoard[coordToIndex(0, 1, 0)] = 'X';
  winBoard[coordToIndex(1, 1, 0)] = 'X';
  winBoard[coordToIndex(2, 1, 0)] = 'X';

  for (const diff of ['easy', 'medium', 'hard']) {
    const move = getBestMove(winBoard, 'O', diff);
    assert.deepEqual(
      { x: move.x, y: move.y, z: move.z },
      { x: 3, y: 3, z: 3 },
      `Bot (${diff}) musí zahrať okamžitú výhru`
    );
  }

  const blockBoard = createEmptyBoard();
  blockBoard[coordToIndex(0, 3, 0)] = 'X';
  blockBoard[coordToIndex(1, 2, 1)] = 'X';
  blockBoard[coordToIndex(2, 1, 2)] = 'X';
  blockBoard[coordToIndex(0, 0, 0)] = 'O';
  blockBoard[coordToIndex(1, 0, 0)] = 'O';

  for (const diff of ['medium', 'hard']) {
    const move = getBestMove(blockBoard, 'O', diff);
    assert.deepEqual(
      { x: move.x, y: move.y, z: move.z },
      { x: 3, y: 0, z: 3 },
      `Bot (${diff}) musí zablokovať súperovu hrozbu 3-v-rade`
    );
  }

  assert.ok(evaluateBoard(winBoard, 'O') < evaluateBoard(createEmptyBoard(), 'O') + 10000);
}

testWinningLinesGeometry();
testStraightAndPlanarWins();
testSpace3DDiagonalWin();
testDrawBoard();
testValidationAndLabels();
testBotImmediateWinAndBlock();

console.log('Všetky testy enginu a AI bota prešli úspešne (76 línií, 3D uhlopriečka, remíza, bot výhra/blok).');
