type Failure = { code: string; message: string } | null;

// The two game RPCs share SQLSTATEs. 55000 also covers waiting rooms and the wrong turn.
export async function gameMoveError(error: Failure, roomStatus: () => Promise<unknown>) {
  switch (error?.code) {
    case '40001': return 'stale';
    case '22023': return 'invalid_move';
    case 'PGRST301': case 'PGRST303': case '28000': return 'auth';
    case '42501': return error.message === 'forbidden' ? 'auth' : 'permission_denied';
    case '55000':
      if (error.message === 'not your turn') return 'invalid_move';
      try {
        const status = await roomStatus();
        if (status === 'finished') return 'finished';
        if (status === 'waiting' || status === 'abandoned') return 'inactive';
      } catch { /* The follow-up read is optional. Never expose provider details. */ }
  }
  return 'move_failed';
}
