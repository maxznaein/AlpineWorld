// The extra resorts keep their permanent mountain IDs and zero-based atlas
// routes. These presentational details never become part of a save or record key.
import {runOf} from './identity.js'
export const expansionLiveries={
  ildervale:['#314f50','#e6d9a8'],
  sereclast:['#a75836','#403446'],
  vambril:['#243d65','#ffc34d'],   // Survey ink; every fourth cabin is brass.
  thimbrake:['#582e47','#b8d962'], // Damson and fresh fern against the firs.
  purliven:['#d75b31','#6337a0'],  // Tangerine and violet over the open bowls.
  isvel:['#26718a','#dce8d9'],
  karnvoss:['#503438','#df9460']
}
const guides={
  ildervale:[
    'Follow the wide birch avenue past the lone crown to the yard.',
    'A granite window opens into an easy-to-read fall line below the shelf.',
    'Step down the wind-packed ridge to a steep white headwall.',
    'The marked powder corridor narrows between two granite walls.',
    'Long gentle arcs link the lanterns without a blind roll.',
    'Link broad, even turns through the silver birches.',
    'Cross a white bench, cut back, and join a long open landing.',
    'Take the gentle road between white trunks and wide resting places.',
    'Weave between three linked birch rooms on a blue fall line.',
    'Bank off the old creek walls until they open to a soft landing.',
    'Keep to the marked crest between the east and west viewpoints.',
    'Make a careful entry below the pinnacle before the steep face.'
  ],
  sereclast:[
    'Sweep around the red sails on a broad bench above the basin.',
    'Link the two copper shelves below warm sandstone walls.',
    'A dry, exposed ridge steepens into the red headwall.',
    'Follow the wands through the tight sandstone throat.',
    'Wind down an even road past the scupper house and ochre bench.',
    'Two wide bays connect the lanterns on the sunny flank.',
    'Three linked shelves cross the flank and flatten in the basin.',
    'Round three ochre sails on a broad family bench.',
    'Link the sheltered blue bays above the lower juniper brush.',
    'Bank around the red sandstone fins until the wash opens.',
    'Stay on the divide for views into both dry basins.',
    'A tight gate gives way to two steep pitches on the saffron face.'
  ],
  vambril:[
    'Follow the shale rim to an open traverse.',
    'Follow the fall line past the chalk band to a broad finish.',
    'Cross the shelf between two steep faces.',
    'A narrow chute spills onto a wide debris apron.',
    'Take the stone switchbacks down to the survey bridge.',
    'Link long sweeping turns above Flag Bench.',
    'Catch your breath on the bench between two plunges.'
  ],
  thimbrake:[
    'Pass between close firs to reach the fern clearing.',
    'Tight switchbacks step down through the low cedars.',
    'A steep wooded ridge funnels into Snag Alley.',
    'Slip through the slot to the powder fan below.',
    'A gentle cut winds along the fern banks.',
    'Short turns thread the firs before a small meadow.',
    'Double back across the slope, then weave to the finish.'
  ],
  purliven:[
    'Shallow waves give way to the Lemon Flats.',
    'Ride the high berm around a bowl of rolling snow.',
    'A raised lip launches you onto a steep landing.',
    'The narrow mouth opens onto a fan of snow pillows.',
    'Cross three low rises in a wide, open meadow.',
    'Skip from crest to crest into a wide landing field.',
    'Offset pillows lead left and right to one last pop.'
  ],
  isvel:[
    'Follow broad turns below the wall of blue ice.',
    'Traverse the moraine to the ice window, then open into the run-out.',
    'Two steep icefall pitches break at Crownfall Bench.',
    'Stay between the wands through Broken Glacier.',
    'Take gentle traverses from the survey shelter to the low moraine.',
    'Weave across open snow below the ice lantern.',
    'Cross two offset shelves before the pale sluice.',
    'Use the wide linked bends and pause on the low-hill meadow.',
    'Thread the frostpine avenue before the trees open by the tow.',
    'Bank into the gully, recover on the shelf and finish in the pebble fan.',
    'Stay on the wands of the crest; both glaciers come into view.',
    'Take two pitches between the seracs, with one short traverse to regroup.'
  ],
  karnvoss:[
    'Take the easy open rim to the daylight on Hearth Flats.',
    'Sweep across old lava terraces and down to Slide Brook.',
    'A steep caldera face eases at the shelf before falling away again.',
    'Take the marked narrow vent to the ash fan.',
    'Follow the long easy road round the basin to Cinder Bridge.',
    'Traverse below the basalt step and curve into the South Apron.',
    'Link the two sweeping flanks above the cinder run-out.',
    'Round the sheltered inner rim on the long family road.',
    'Find an easy rhythm between the dark junipers and scattered openings.',
    'Follow the creek-cut turns under high banks to the wide lava fan.',
    'Traverse the basalt divide with views over a bowl to each side.',
    'Commit to the steeper scar, then make room on the rough stone apron.'
  ]
}
export const runGuide=c=>guides[c.m.id]?.[c.route]??runOf(c.mountain,c.route)?.guide??''
