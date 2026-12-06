const descriptions = {
  action: "Action games emphasize quick reactions and direct control, often challenging players with combat, movement, or other real-time obstacles.",
  adventure: "Adventure games focus on exploring places, following stories, and interacting with characters or objects. Puzzles and discovery often help players progress.",
  platformer: "Platformers challenge players to move through levels by running, jumping, climbing, or navigating obstacles with precise timing.",
  shooter: "Shooter games center on aiming and using ranged weapons or other projectiles. They can be played from a first-person, third-person, or other perspective.",
  simulation: "Simulation games model activities, systems, or environments, allowing players to experiment with experiences such as flying, building, or managing a community.",
  fighting: "Fighting games focus on direct battles between characters, using attacks, defenses, and combinations of moves to defeat an opponent.",
  racing: "Racing games challenge players to compete for position or time while controlling vehicles, characters, or other means of movement.",
  casual: "Casual games are generally designed to be approachable, with rules or controls that are easy to pick up. They can span many gameplay styles and session lengths.",
  indie: "Indie games are made independently of a major publisher or with substantial creative independence. They can belong to any genre and vary widely in scale and style.",
  sports: "Sports games adapt athletic activities and competitions into interactive play, from realistic simulations to more imaginative or arcade-style versions.",
  strategy: "Strategy games emphasize planning and decision-making, often involving the management of resources, units, or territory to achieve a goal.",
  puzzle: "Puzzle games challenge players to solve problems by recognizing patterns, applying logic, or manipulating objects and systems.",
  rpg: "Role-playing games let players develop characters through choices, abilities, equipment, or progression, often within a story-driven world.",
};

const aliases = {
  platform: "platformer",
  simulator: "simulation",
  sport: "sports",
  roleplayingrpg: "rpg",
  roleplayinggamesrpg: "rpg",
};

function normalize(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function getGameGenreDescription(genre) {
  if (genre.description || genre.summary || genre.bio) {
    return genre.description || genre.summary || genre.bio;
  }
  for (const value of [genre.slug, genre.name]) {
    const key = normalize(value);
    const description = descriptions[aliases[key] || key];
    if (description) return description;
  }
  console.warn("No description is available for game genre:", genre.name || genre.slug);
  return null;
}
