'use server';
import { authClient } from '../../../lib/auth';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';

export async function updateGameConfig(form: FormData) {
  const key = String(form.get('game_key') ?? '');
  const enabled = String(form.get('enabled') ?? '') === 'true';
  const solo = String(form.get('solo_enabled') ?? '') === 'true';
  const multi = String(form.get('multiplayer_enabled') ?? '') === 'true';
  const xp = Number(form.get('reward_xp'));
  const coins = Number(form.get('reward_coins'));
  if (!['tic-tac-toe','memory-pairs','gomoku'].includes(key) || !Number.isInteger(xp) || !Number.isInteger(coins)) redirect('/studio/games?status=invalid');
  const client = await authClient(true);
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const session = await client.rpc('dx_session_active');
  if (session.error || session.data !== true) redirect('/login?status=session');
  const { data: admin, error: adminError } = await client.rpc('dx_is_admin');
  if (adminError || admin !== true) redirect('/account');
  const { error: result } = await client.rpc('dx_game_admin_update_config', {
    p_game_key: key, p_enabled: enabled, p_solo_enabled: solo, p_multiplayer_enabled: multi,
    p_reward_xp: xp, p_reward_coins: coins,
  });
  if (result) redirect('/studio/games?status=failed');
  revalidatePath('/studio/games');
  revalidatePath('/games');
  redirect('/studio/games?status=saved');
}


export async function updateQuestConfig(form: FormData) {
  const key = String(form.get('quest_key') ?? '');
  const enabled = String(form.get('enabled') ?? '') === 'true';
  const target = Number(form.get('target'));
  const xp = Number(form.get('reward_xp'));
  const coins = Number(form.get('reward_coins'));
  if (!/^[a-z0-9-]{2,48}$/.test(key) || !Number.isInteger(target) || !Number.isInteger(xp) || !Number.isInteger(coins)) redirect('/studio/games?status=invalid');
  const client = await authClient(true);
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const session = await client.rpc('dx_session_active');
  if (session.error || session.data !== true) redirect('/login?status=session');
  const { data: admin, error: adminError } = await client.rpc('dx_is_admin');
  if (adminError || admin !== true) redirect('/account');
  const { error: result } = await client.rpc('dx_game_admin_update_quest', { p_quest_key: key, p_enabled: enabled, p_target: target, p_reward_xp: xp, p_reward_coins: coins });
  if (result) redirect('/studio/games?status=failed');
  revalidatePath('/studio/games'); revalidatePath('/games');
  redirect('/studio/games?status=saved');
}

export async function updateAchievementConfig(form: FormData) {
  const key = String(form.get('achievement_key') ?? '');
  const enabled = String(form.get('enabled') ?? '') === 'true';
  const target = Number(form.get('target'));
  const xp = Number(form.get('reward_xp'));
  const coins = Number(form.get('reward_coins'));
  if (!/^[a-z0-9-]{2,48}$/.test(key) || !Number.isInteger(target) || !Number.isInteger(xp) || !Number.isInteger(coins)) redirect('/studio/games?status=invalid');
  const client = await authClient(true);
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email_confirmed_at) redirect('/login');
  const session = await client.rpc('dx_session_active');
  if (session.error || session.data !== true) redirect('/login?status=session');
  const { data: admin, error: adminError } = await client.rpc('dx_is_admin');
  if (adminError || admin !== true) redirect('/account');
  const { error: result } = await client.rpc('dx_game_admin_update_achievement', { p_achievement_key: key, p_enabled: enabled, p_target: target, p_reward_xp: xp, p_reward_coins: coins });
  if (result) redirect('/studio/games?status=failed');
  revalidatePath('/studio/games'); revalidatePath('/games');
  redirect('/studio/games?status=saved');
}
