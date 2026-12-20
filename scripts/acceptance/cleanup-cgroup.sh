#!/usr/bin/env bash
# Source from the private daemon launcher. Call after stopping dockerd and
# moving the launcher back to its original group. Never kill or move peers.
cleanup_acceptance_cgroup() {
  local group="/sys/fs/cgroup/wp-rc-$$" child attempt
  for ((attempt=1; attempt<=60; attempt++)); do
    if grep -qx 'populated 0' "$group/cgroup.events"; then
      # Building in this group can leave an empty BuildKit subgroup.
      # rmdir refuses populated groups and unexpected descendants.
      for child in "$group/runner" "$group/buildkit"; do
        if [[ -d "$child" ]]; then
          rmdir -- "$child" || return 1
          printf 'Removed empty %s\n' "$child"
        fi
      done
      rmdir -- "$group" || return 1
      [[ ! -e "$group" ]] || return 1
      printf 'Verified private cgroup absent: %s\n' "$group"
      return 0
    fi
    sleep 0.5
  done
  printf 'Private cgroup did not drain: %s\n' "$group" >&2
  return 1
}
