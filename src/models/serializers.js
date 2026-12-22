'use strict';

/** Strip internal/secret fields before a record leaves the API. */
function publicUser(user) {
  if (!user) return null;
  const { passwordHash, passwordSalt, ...rest } = user;
  return rest;
}

const publicProject = (project) => ({ ...project });
const publicTask = (task) => ({ ...task });
const publicComment = (comment) => ({ ...comment });

module.exports = { publicUser, publicProject, publicTask, publicComment };
