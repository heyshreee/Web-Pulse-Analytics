import supabase from '../config/supabase.js';
import { hasActiveMembership } from '../utils/projectAuth.js';

// A new membership has a new UUID, even for the same user and project.
// A delayed join or a missed Redis eviction can only reach the old room.
export function memberRoom(projectId, membershipId) {
  return `project_${projectId}:member:${membershipId}`;
}

export async function emitProjectActivity(io, projectId, event) {
  const { data, error } = await supabase.from('project_members')
    .select('id, role, status').eq('project_id', projectId).eq('status', 'active');
  const rooms = [`project_${projectId}`]; // Only direct owners join this room.
  if (!error && Array.isArray(data)) {
    for (const member of data) {
      if (member.id && hasActiveMembership(member)) rooms.push(memberRoom(projectId, member.id));
    }
  }
  io.to(rooms).emit('activity_new', event);
}
