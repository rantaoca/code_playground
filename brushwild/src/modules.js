// Every module that needs the libraries, in the order they start. main.js loads this file while the workers already paint.
import animals from './animals/animals.js';
import fish from './animals/fish.js';
import trail from './animals/trail.js';
import fight from './fight/fights.js';
import input from './input/input.js';
import look from './look/look.js';
import marks from './look/marks.js';
import ripples from './look/ripples.js';
import hands from './player/hands.js';
import player from './player/player.js';
import map from './quest/map.js';
import quest from './quest/quest.js';
import scenery from './quest/scenery.js';
import save from './save.js';
import sound from './sound/sound.js';
import show from './survive/show.js';
import things from './survive/things.js';
import ask from './ui/ask.js';
import teach from './ui/teach.js';
import ui from './ui/ui.js';
import world from './world/world.js';

export default [look, input, world, player, things, quest, hands, map, scenery, show, animals, fish, trail, ripples, fight, marks, sound, ui, ask, teach, save];
