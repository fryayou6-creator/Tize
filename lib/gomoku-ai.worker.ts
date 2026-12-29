import { computeBotMove } from './gomoku-ai';
import { BotDifficulty, Player } from './types';

interface WorkerRequest {
  requestId: number;
  board: Int8Array;
  botPlayer: Player;
  difficulty: BotDifficulty;
}

interface WorkerResponse {
  requestId: number;
  move: { row: number; col: number };
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { requestId, board, botPlayer, difficulty } = event.data;
  const move = computeBotMove(board, botPlayer, difficulty);
  const response: WorkerResponse = { requestId, move };
  self.postMessage(response);
};
