export type Phase = 'lobby' | 'voting' | 'curating' | 'playing' | 'gameover';
export type Team = 'A' | 'B';

export interface Player {
  id: string;
  name: string;
  team: Team | null;
}

export interface Question {
  id: string;
  text: string;
}

export interface BoardAnswer {
  text: string;
  count: number;
  points: number;
  revealed: boolean;
}

export interface Faceoff {
  roundId: string;
  buzzedBy: string | null; // playerId
}

export interface PlayState {
  questionId: string | null;
  strikes: number; // 0..3
  stealPending: boolean;
  roundPoints: number;
  faceoff: Faceoff | null;
  playedQuestionIds: string[];
}

export interface Room {
  code: string;
  version: number;
  hostId: string;
  phase: Phase;
  createdAt: number;

  players: Player[];
  teams: {
    A: { name: string; score: number };
    B: { name: string; score: number };
  };

  questions: Question[];
  votes: Record<string, Record<string, string>>; // votes[questionId][playerId] = answer
  boards: Record<string, BoardAnswer[]>; // built during curation

  play: PlayState;
}

// ---- Actions ----
export type Action =
  | { type: 'assignTeam'; payload: { playerId: string; team: Team | null } }
  | { type: 'renameTeam'; payload: { team: Team; name: string } }
  | { type: 'setPhase'; payload: { phase: Phase } }
  | { type: 'setQuestions'; payload: { questions: Question[] } }
  | { type: 'submitVote'; payload: { questionId: string; answer: string } }
  | { type: 'curateBoard'; payload: { questionId: string; answers: BoardAnswer[] } }
  | { type: 'startQuestion'; payload: { questionId: string } }
  | { type: 'buzz'; payload: { playerId: string } }
  | { type: 'clearBuzz'; payload: {} }
  | { type: 'reveal'; payload: { index: number } }
  | { type: 'strike'; payload: {} }
  | { type: 'award'; payload: { team: Team } }
  | { type: 'endGame'; payload: {} }
  | { type: 'playAgain'; payload: {} };

export interface ActionEnvelope {
  actorId: string;
  type: Action['type'];
  payload?: any;
}
