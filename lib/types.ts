export type Player = 1 | 2; // 1 = Nwa (Black), 2 = Wouj (Red)
export type CellValue = 0 | Player;

export type GameMode =
  | 'free_local'
  | 'free_bot'
  | 'bet_bot'
  | 'bet_online';

export type BotDifficulty = 'easy' | 'hard' | 'extreme' | 'unbeatable';

export type ScreenView = 'menu' | 'playing';

export type NotebookTheme = 'paper' | 'dark';

export interface MoveRecord {
  row: number;
  col: number;
  player: Player;
  moveNumber: number;
}

export interface WinResult {
  winner: Player;
  line: Array<{ row: number; col: number }>;
}

export interface MatchOutcome {
  winner: Player | 'draw';
  winLine: Array<{ row: number; col: number }>;
  playerWon?: boolean; // undefined in local 2-player
  reason?: 'five_in_a_row' | 'timeout' | 'draw' | 'forfeit';
  stake: number;
  pot: number;
  fee: number;
  netChange: number; // +profit, -loss, 0 draw/free
  payout: number; // amount returned to wallet on end (e.g. stake*2, 90% pot, or stake refund)
}

export interface MatchHistoryItem {
  id: string;
  date: string;
  mode: GameMode;
  difficulty?: BotDifficulty;
  roomCode?: string;
  winner: Player | 'draw';
  playerColor?: Player;
  movesCount: number;
  stake: number;
  pot: number;
  fee: number;
  netChange: number;
}

export type WalletProvider = 'MonCash' | 'NatCash';
export type WalletRequestType = 'deposit' | 'withdraw';
export type WalletRequestStatus = 'pending' | 'completed';

export interface WalletRequest {
  id: string;
  reference: string;
  type: WalletRequestType;
  provider: WalletProvider;
  phone: string;
  amount: number;
  status: WalletRequestStatus;
  createdAt: string;
}

export interface OnlineRoomMove {
  row: number;
  col: number;
  player: Player;
  moveNumber: number;
  timestamp: number;
}

export interface OnlineRoom {
  code: string;
  stake: number;
  pot: number;
  fee: number;
  winnerPayout: number;
  hostColor: Player;
  guestJoined: boolean;
  guestIsSimulated: boolean;
  hostId: string;
  guestId?: string;
  status: 'waiting' | 'playing' | 'finished';
  moves: OnlineRoomMove[];
  winner?: Player | 'draw';
  createdAt: number;
  updatedAt: number;
}

export interface AppPreferences {
  notebookTheme: NotebookTheme;
  soundEnabled: boolean;
}

export interface UserProfile {
  id: string;
  username: string;
  balance: number;
  is_admin: boolean;
  email?: string;
  avatar_url?: string | null;
}

export interface PlayerBadgeInfo {
  id?: string;
  username: string;
  avatar_url?: string | null;
}

export interface SupabaseRoom {
  id: string;
  code: string;
  host_id: string;
  guest_id: string | null;
  host_username: string;
  guest_username: string | null;
  stake: number;
  pot: number;
  fee: number;
  winner_payout: number;
  status: 'waiting' | 'pending_host' | 'playing' | 'finished' | 'cancelled' | 'expired';
  is_public?: boolean;
  expires_at?: string | null;
  moves: OnlineRoomMove[];
  current_turn: Player;
  winner_id: string | null;
  winner_username?: string | null;
  payout?: number;
  finished_at?: string | null;
  turn_started_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export type TransactionStatus = 'pending' | 'approved' | 'rejected';

export interface SupabaseTransaction {
  id: string;
  user_id: string;
  type: WalletRequestType;
  provider: WalletProvider;
  phone: string;
  amount: number;
  reference: string;
  status: TransactionStatus;
  created_at: string;
  updated_at?: string;
  profiles?: {
    username?: string;
  } | null;
}

export const BOARD_SIZE = 50;
export const WIN_LENGTH = 5;
export const INITIAL_BALANCE = 1000;
export const MIN_BET = 250;
export const PLATFORM_FEE_RATE = 0.1;

export function getPlayerName(player: Player): string {
  return player === 1 ? 'Nwa' : 'Wouj';
}

export function getDifficultyLabel(difficulty: BotDifficulty): string {
  switch (difficulty) {
    case 'easy':
      return 'Fasil';
    case 'hard':
      return 'Difisil';
    case 'extreme':
      return 'Ekstrèm';
    case 'unbeatable':
      return 'Bot Enbatab';
  }
}

export function getModeLabel(mode: GameMode, difficulty?: BotDifficulty): string {
  switch (mode) {
    case 'free_local':
      return '2 Jwè Lokal (Gratis)';
    case 'free_bot':
      return `Kont Bot · ${difficulty ? getDifficultyLabel(difficulty) : 'Fasil'}`;
    case 'bet_bot':
      return 'Pari · Bot Enbatab';
    case 'bet_online':
      return 'Pari Enliy';
  }
}

export function formatHTG(amount: number): string {
  return `${new Intl.NumberFormat('fr-HT', {
    maximumFractionDigits: 0,
  }).format(Math.round(amount))} HTG`;
}
