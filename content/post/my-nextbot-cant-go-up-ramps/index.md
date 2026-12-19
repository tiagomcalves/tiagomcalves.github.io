---
date: '2026-12-18T21:33:10Z'
draft: false
title: "My nextbot can't go up ramps"
tags: ["Game Scripting", "Lua", "Modding", "Profiling",]
cover:
  image: "my-nextbot-cant-go-up-ramps-thumbnail.jpg"
  # can also paste direct link from external site
  # ex. https://i.ibb.co/K0HVPBd/paper-mod-profilemode.png
  alt: "my-nextbot-cant-go-up-ramps-thumbnail"
  relative: false # To use relative path for cover image, used in hugo Page-bundles
---
---
# Alternative title: I mess around with a nextbot, look at Source SDK code, check and record case demonstrations and make a bunch of assumptions

I have always liked to venture into game scripting; it is actually what made me become passionate about programming.  
[Garry's Mod](https://store.steampowered.com/app/4000/Garrys_Mod/) is, mainly, a sandbox game that supports [Lua](https://en.wikipedia.org/wiki/Lua) to let you script your own gamemodes, entities, the lot. 
Having written some Lua before, I never got really into the topic of scripting [Nextbots](https://developer.valvesoftware.com/wiki/NextBot), which actually uses [coroutines](https://www.lua.org/pil/9.html) for handling their state behavior. This presented a great opportunity to learn about coroutines by [creating a simple Nextbot for Garry's mod](https://wiki.facepunch.com/gmod/NextBot_NPC_Creation).  
This was my original plan atleast.  

A fair warning:  
this article is mostly a documented journey of my learning experience and my thoughts were all over the place.  
I poked around, found some interesting stuff, some were later discovered to be already well documented on the [Valve developer wiki](https://developer.valvesoftware.com/wiki/Main_Page); also made some assumptions and conclusions that may be wrong. It was still fun to go through it all.  

## a new test subject spawns

So, hypothetical reader:  
Meet Bob 
![bob's ugly mug](images/bob-ugly-mug.jpg)

He's not a looker but a nice chap!  
Having a bit of a bad eyesight, if he sees someone within a certain distance, he will stretch his neck and come close to say hi!  

In Bob's `ENT:ChaseEnemy( options )`, the coroutine yields (gives up it's turn for other coroutines to run) after instructing Bob to move along his path closer to you, by calling `path:Update( self )` (as commented in the tutorial) at each loop run.  
Yielding the coroutine is done by calling `coroutine.yield()`, and it resumes at the next scheduled engine tick.

{{< video src="videos/1tick-per-loop.mp4" width="100%" >}}

In GMod's Lua variant (called GLua), there is an implementation of `coroutine.wait(seconds)` [[source]](https://github.com/Facepunch/garrysmod/blob/master/garrysmod/lua/includes/extensions/coroutine.lua#L15-L26).    
It is simply `coroutine.yield()` but constrained in a while loop for a time period. In practice, any positive number will make the coroutine yield for, at minimum, the supplied timeframe.  


## about those 'ticks'

Notice how I said "next **scheduled** engine tick".  
This is due to the code that manages updates to Nextbots using the following [macro](https://github.com/ValveSoftware/source-sdk-2013/blob/3e957b70b167929f120360115d359d1ecb4c1699/src/game/shared/shareddefs.h#L17) to set how many engine ticks should pass before updating nextbot states:  
```cpp
#define TIME_TO_TICKS( dt )		( (int)( 0.5f + (float)(dt) / TICK_INTERVAL ) )
```

Going through the NextBotManager singleton class from the Source SDK, you can get the following:  
- At class instance initialisation, the data member that keeps tabs on the current updating rate is `m_iUpdateTickrate` is set to 0.  
- the update tick rate can be changed by modifying the cvar value `nb_update_frequency` (default being 0.1)  
- At every `NextBotManager::Update( void )` call, it uses `TIME_TO_TICKS( nb_update_frequency.GetFloat() )` to check for frequency setting changes.    

The default tick interval for Garry's Mod is in 15ms intervals ([source](https://wiki.facepunch.com/gmod/GM:Tick)) (66 tickrate, much like HL2DM, CSS and most Source multiplayer mods), so the result of TIME_TO_TICKS( 0.1 ) should be  
```
TIME_TO_TICKS( 0.1 ) = (0.5 + 0.1/0.015) = (int)7.16666667 = 7
```

This is why you get this message on the first time you launch your server and spawn your first Nextbot:  
```txt
NextBot tickrate changed from 0 (0.000ms) to 7 (0.105ms)
```  
([source](https://github.com/ValveSoftware/source-sdk-2013/blob/3e957b70b167929f120360115d359d1ecb4c1699/src/game/server/NextBot/NextBotManager.cpp#L331-L341))


### nextbots in singleplayer
The previous video demonstration was in singleplayer mode. Garry's Mod has nextbots implemented in singleplayer but the updating tick interval for nextbots seems hardcoded to 1 tick, making changes to `nb_update_frequency` irrelevant. The message on the first nextbot spawned is always:  
```txt
NextBot tickrate changed from 0 (0.000ms) to 1 (0.015ms)
```
I am probably wrong so don't quote me on this one but it's almost like it was changed as such:  
```cpp
int tickRate = 1; //TIME_TO_TICKS( nb_update_frequency.GetFloat() );
```

```txt
A small observation:
I tried to find other examples for references but Nextbots are not implemented in the Source SDK singleplayer branch. I also tried to launch Left 4 Dead 2 in a SinglePlayer campaign but it is still technically multiplayer, the SurvivorBots occupy player slots.

In Valve's previous titles that utilized their old engine, GoldSrc, you could toggle if you wanted to launch your listen server instance in singleplayer or multiplayer using the cvar `deathmatch 0/1`, it will happily settle for whatever `maxplayers` cvar value is set.
This does not work in Valve's Source titles, maxplayers has a hardcoded minimum.
```

For now, I've got some benchmarks to share in a singleplayer environment.  
Since Bob is a chill guy and has no rush to go places, what happens if you try to set it to yield 2 ticks?  
`coroutine.wait(0.02)`

{{< video src="videos/2tick-per-loop.mp4" width="100%" >}}

Ok, he seems to turn around a bit slower (rotating the model yaw angle that is) and takes turns a little wider, but nothing impactful.
Let's be a bit bold and try to yield 3 ticks (by calling wait(0.035) or similar):

{{< video src="videos/3tick-per-loop.mp4" width="100%" >}}

You can see that he's taking some more of his time in turning around now and I am fine with that!


### How many can I have?

What if Bob calls his friends to join?  All of his 125 friends to be exact?
What if Bob and his friends all run at 1 tick interval and start following the same target at the same time?

{{< video src="videos/1tick-blob.mp4" width="100%" >}}

(Apparently a collective of Bobs is a Blob, heh)  
![group of bobs](images/group-of-bobs.png)  


Right...  
What if they yield for 3 ticks?

{{< video src="videos/3tick-blob.mp4" width="100%" >}}  

A bit more playable, I would guess around an average of 10 FPS higher, but bear in mind that this was in a Listen server in Singleplayer. Things are different in a multiplayer instance alone, not to mention in a dedicated server.  

#### An observation:
You would think that, if you want the Nextbot to wait 3 update ticks to run again, you would just do:
```lua
coroutine.yield()
coroutine.yield()
coroutine.yield()
```
and you are right, but depending on server load, the Update routine can call a bunch of bots in batches.  
In a Listen server, your client also doubled as the server and it ties to your FPS, so a lower framerate will affect that aswell.  
But the rules change when you switch to a multiplayer instance. The previous demonstrations were in singleplayer, with the hardcoded updating tick rate.  
But here is an example of a single bot, in a multiplayer instance of a listen server;  
since the default updating tick rate is 7 ticks, your 3 consecutive `coroutine.yield() will turn into 21 yielded ticks:  

{{< video src="videos/dont-rely-on-coroutine-yield.mp4" width="100%" >}}  
(the video is weirdly cropped so you can see the net_graph with some activity (which implies that way more code is running), the console log and Bob struggling to move)  

A fun gamemode usually won't have just one Nextbot though, which you will find very quickly due the following:  

#### Something else:

When `nb_update_debug` is enabled, alot of messages are shown in the console;  
This is one of these messages on a dedicated server, when processing 125 Bobs:
```
Frame   748715/tick   135944:  71 run of 125,  71 sliders,  53 blocked slides, scheduled  18 for next tick,  18 intentional sliders, 0 nonresponsive, 0 dead
```

Breaking this down, it means that
- 71 bots were notified to run an update on this tick
```
In ::Update() you have a local int nTargetToRun = ceilf( (float)( m_botList.Count() - nDead ) / (float)m_iUpdateTickrate ) 
= ceilf( 125 / 7 ) = ceilf( 17.857142857142857142857142857143 ) = 18 nextbot limit to be updated this tick
```  
- There is a budget of 18 to run these 71  
- 71 sliders (__g_nSlid__) are the bots that are not flagged to be updated,  
- 53 of these are blocked (__g_nBlockedSlides__) due to reaching the `nb_update_maxslide` limit (**2**)  

So this means that the more bots are running, the bigger the batch of bots to run on every updating tick.  
This sounds obvious but the most interesting part is that, the more bots join, the more spread out the routines are called within the 7 tick budget (?)

I tested this by spawning one bot at a time and log the time measure on every while loop of the ChaseEnemy coroutine, this is the result:
(Using `coroutine.wait(0.10)` in this test)
```
First Nextbot joins
time elapsed: 0.1056101 msg, engine ticks passed: 7 (tick interval is 0.014999999664724)
time elapsed: 0.1048301 msg, engine ticks passed: 7 (tick interval is 0.014999999664724)
time elapsed: 0.1047780 msg, engine ticks passed: 7 (tick interval is 0.014999999664724)
time elapsed: 0.1047241 msg, engine ticks passed: 7 (tick interval is 0.014999999664724)
... (repeats)

Second Nextbot joins
time elapsed: 0.0236948 msg, engine ticks passed: 1 (tick interval is 0.014999999664724)
time elapsed: 0.0810403 msg, engine ticks passed: 6 (tick interval is 0.014999999664724)
time elapsed: 0.0240702 msg, engine ticks passed: 1 (tick interval is 0.014999999664724)
time elapsed: 0.0796068 msg, engine ticks passed: 6 (tick interval is 0.014999999664724)
time elapsed: 0.0241715 msg, engine ticks passed: 1 (tick interval is 0.014999999664724)
time elapsed: 0.0805274 msg, engine ticks passed: 6 (tick interval is 0.014999999664724)
time elapsed: 0.0243807 msg, engine ticks passed: 1 (tick interval is 0.014999999664724)
time elapsed: 0.0803427 msg, engine ticks passed: 6 (tick interval is 0.014999999664724)
... (repeats)

Third Nextbot joins
time elapsed: 0.0486776 msg, engine ticks passed: 3 (tick interval is 0.014999999664724)
time elapsed: 0.0275550 msg, engine ticks passed: 2 (tick interval is 0.014999999664724)
time elapsed: 0.0275409 msg, engine ticks passed: 2 (tick interval is 0.014999999664724)
time elapsed: 0.0486670 msg, engine ticks passed: 3 (tick interval is 0.014999999664724)
time elapsed: 0.0239218 msg, engine ticks passed: 2 (tick interval is 0.014999999664724)
time elapsed: 0.0503439 msg, engine ticks passed: 3 (tick interval is 0.014999999664724)
time elapsed: 0.0250581 msg, engine ticks passed: 2 (tick interval is 0.014999999664724)
time elapsed: 0.0488386 msg, engine ticks passed: 3 (tick interval is 0.014999999664724)
time elapsed: 0.0246070 msg, engine ticks passed: 2 (tick interval is 0.014999999664724)
time elapsed: 0.0502115 msg, engine ticks passed: 3 (tick interval is 0.014999999664724)
time elapsed: 0.0241558 msg, engine ticks passed: 2 (tick interval is 0.014999999664724)
time elapsed: 0.0517510 msg, engine ticks passed: 3 (tick interval is 0.014999999664724)
... (repeats)
```

This is why I am expecting some more flexibility by using `coroutine.wait()` to alleviate some server load on the bots ChaseEnemy coroutine in this experiment.

Here are 125 bots, computing a new path when their `path:GetAge() > 0.21`, using different `coroutine.wait()` values:

![net_graphs](images/graphs.png)

I tried to check if the dark blue line on the bottom of the graph (local player) was on the same height size but, unfortunately, I can't say for certain that the graphs are on the same proportion so they could be wrong, which makes them useless to prove my point.  


### Is there a catch?

(When I mention `Update()`, I mean `NextBotManager::Update()`)  
If you yield more than one `Update()` call, Bob gets too lazy to step up steep ramps.  
As in, if you yield for 2 ticks in single player (1 tick per `Update()`) or 14 ticks in multiplayer (7 ticks per `Update()`)  

(Singleplayer)  
{{< video src="videos/ramp-upwards.mp4" width="100%" >}}  
(Multiplayer)  
{{< video src="videos/ramp-upwards-multiplayer.mp4" width="100%" >}}  
and his knees get too weak to step down  
(Singleplayer)  
{{< video src="videos/ramp-downwards.mp4" width="100%" >}}  
(Multiplayer)  
{{< video src="videos/ramp-downwards-multiplayer.mp4" width="100%" >}}  

So, what gives?
We'll get back to this in a second.


#### Bob's Bounding Box

Every entity in the Source Engine has an [AABB](https://en.wikipedia.org/wiki/Minimum_bounding_box#Axis-aligned_minimum_bounding_box). Some of these entities, being ground combat characters, use these AABB for cheap collision checks the same way the Quake engine did.

As an example from Half-Life 2 and Team Fortress 2, before a ground character model spawns, most of them have code to set the pretended Hull shape.

In Half-Life 2, there is a predefined set hull shapes for NPC ground characters to choose from:
```cpp
ai_hull_t  Human_Hull			(bits_HUMAN_HULL,			"HUMAN_HULL",			Vector(-13,-13,   0),	Vector(13, 13, 72),		Vector(-8,-8,   0),		Vector( 8,  8, 72) );
ai_hull_t  Small_Centered_Hull	(bits_SMALL_CENTERED_HULL,	"SMALL_CENTERED_HULL",	Vector(-20,-20, -20),	Vector(20, 20, 20),		Vector(-12,-12,-12),	Vector(12, 12, 12) );
ai_hull_t  Wide_Human_Hull		(bits_WIDE_HUMAN_HULL,		"WIDE_HUMAN_HULL",		Vector(-15,-15,   0),	Vector(15, 15, 72),		Vector(-10,-10, 0),		Vector(10, 10, 72) );
ai_hull_t  Tiny_Hull			(bits_TINY_HULL,			"TINY_HULL",			Vector(-12,-12,   0),	Vector(12, 12, 24),		Vector(-12,-12, 0),	    Vector(12, 12, 24) );
ai_hull_t  Wide_Short_Hull		(bits_WIDE_SHORT_HULL,		"WIDE_SHORT_HULL",		Vector(-35,-35,   0),	Vector(35, 35, 32),		Vector(-20,-20, 0),	    Vector(20, 20, 32) );
ai_hull_t  Medium_Hull			(bits_MEDIUM_HULL,			"MEDIUM_HULL",			Vector(-16,-16,   0),	Vector(16, 16, 64),		Vector(-8,-8, 0),	    Vector(8, 8, 64) );
ai_hull_t  Tiny_Centered_Hull	(bits_TINY_CENTERED_HULL,	"TINY_CENTERED_HULL",	Vector(-8,	-8,  -4),	Vector(8, 8,  4),		Vector(-8,-8, -4),		Vector( 8, 8, 4) );
ai_hull_t  Large_Hull			(bits_LARGE_HULL,			"LARGE_HULL",			Vector(-40,-40,   0),	Vector(40, 40, 100),	Vector(-40,-40, 0),		Vector(40, 40, 100) );
ai_hull_t  Large_Centered_Hull	(bits_LARGE_CENTERED_HULL,	"LARGE_CENTERED_HULL",	Vector(-38,-38, -38),	Vector(38, 38, 38),		Vector(-30,-30,-30),	Vector(30, 30, 30) );
ai_hull_t  Medium_Tall_Hull		(bits_MEDIUM_TALL_HULL,		"MEDIUM_TALL_HULL",		Vector(-18,-18,   0),	Vector(18, 18, 100),	Vector(-12,-12, 0),	    Vector(12, 12, 100) );
```
([source, contains ai_hull_t struct definition](https://github.com/ValveSoftware/source-sdk-2013/blob/3e957b70b167929f120360115d359d1ecb4c1699/src/game/server/ai_hull.cpp#L11-L67))

![hl2 bbox](images/hl2-bbox.png)

In TF2, all 9 classes have the same bounding box (aka Hull) size:  
```cp
static CViewVectors g_TFViewVectors(
	Vector( 0, 0, 72 ),		//VEC_VIEW (m_vView) eye position
							
	Vector(-24, -24, 0 ),	//VEC_HULL_MIN (m_vHullMin) hull min
	Vector( 24,  24, 82 ),	//VEC_HULL_MAX (m_vHullMax) hull max
												
	Vector(-24, -24, 0 ),	//VEC_DUCK_HULL_MIN (m_vDuckHullMin) duck hull min
	Vector( 24,  24, 62 ),	//VEC_DUCK_HULL_MAX	(m_vDuckHullMax) duck hull max
	Vector( 0, 0, 45 ),		//VEC_DUCK_VIEW		(m_vDuckView) duck view
												
	Vector( -10, -10, -10 ),	//VEC_OBS_HULL_MIN	(m_vObsHullMin) observer hull min
	Vector(  10,  10,  10 ),	//VEC_OBS_HULL_MAX	(m_vObsHullMax) observer hull max
												
	Vector( 0, 0, 14 )		//VEC_DEAD_VIEWHEIGHT (m_vDeadViewHeight) dead view height
);				
```
([source](https://github.com/ValveSoftware/source-sdk-2013/blob/3e957b70b167929f120360115d359d1ecb4c1699/src/game/shared/tf/tf_gamerules.cpp#L1338-L1373))

The line up  
![TF2 classes BBox in-game](images/tf2-lineup-bbox.jpg)  

These are the cases for these particular games.

##### What about Nextbots like Bob?

When compiling a Source engine 3D model file, the [model compiler](https://developer.valvesoftware.com/wiki/StudioMDL_(Source)) needs a few files with the necessary data: the [SMD file(s)](https://developer.valvesoftware.com/wiki/SMD) which contain 3D model data in ASCII, and a [QC file](https://developer.valvesoftware.com/wiki/QC) which is a plaintext file used for some of the model's attributes.

What sets the default bounding box size to Nextbots is the attribute [`bbox`](https://developer.valvesoftware.com/wiki/$bbox) defined in the QC file.  
This attribute can be automatically generated by the modeler at compile time or manually defined by the user.  
My assumption is that, when Valve created some of the models, very few of them were set manually, like in `classic.mdl` or `police.mdl`, which you can tell by the whole values matching `HUMAN_HULL` size.

(My assumption on this in particular is that, when you set in-game to draw the render boxes with `r_drawrenderboxes 1` (or individually with `cl_ent_rbox`) ([source](https://developer.valvesoftware.com/wiki/Ent_rbox)), the NPC idle animation render box would be the same size as the autogenerated `$bbox` if they were not manually set.)


Now, here is *poison.mdl* (Bob's Model) render in [HLMV](https://developer.valvesoftware.com/wiki/Half-Life_Model_Viewer_(Source))  
![default AABB in HLMV](images/movement-box-hlmv.bmp)  

and here is how it looks in-game:  

![default bbox](images/default-bbox.jpg)  

![default bbox below floor](images/bbox-below-floor.jpg )  

By decompiling the [model](https://developer.valvesoftware.com/wiki/MDL), we can get and inspect the files that make the model, one of these being the [QC file](https://developer.valvesoftware.com/wiki/QC).

Our friend Bob had his `$bbox` value autogenerated so hard into the ground. To make matters worse, there seems to be an inconsistency in loading the minimum vector's Z value, turning it even lower. 

**Obs:** I used the decompiler included in [Crowbar](https://developer.valvesoftware.com/wiki/Crowbar)'s toolset.
To get Nextbot's current Collision bounding box vectors, you can simply use [this](https://wiki.facepunch.com/gmod/Entity:GetCollisionBounds):
```lua
local min, max = self:GetCollisionBounds()
MsgN("min ", min, " max ", max) 
```
Some examples:

**classic.mdl**
```
// decompiled from .mdl
$bbox -13 -13 0 13 13 72
// output in gmod: 
min -13.000000 -13.000000 -4.686059 max 13.000000 13.000000 72.000000
```

**poison.mdl**
```
// decompiled from .mdl
$bbox -11.219 -25.386 -5.666 42.985 21.53 60.878
// output in gmod: 
min -11.218666 -25.385536 -7.757392 max 42.985039 21.529793 60.878269
```

**stalker.mdl**
```
// decompiled from .mdl
$bbox -8.451 -21.032 0.289 5.862 18.45 75.51
// output in gmod: 
min -8.451143 -21.031879 -4.574176 max 6.307758 18.449871 75.509964
```

I can understand some floating-point inconsistency but some are just weird, like stalker's maximum X jumping from 5.862 to 6.308; but something else is lowering the minimum Z component.  

The conclusion is that Bob is dragging his bounding box (through the ground?) when climbing up and down ramps, costing him some speed on each updating tick call.  
This artifact is way clearer when we yield the loop that calls `path:Update( self )` to make him move, since a tick not moving is a tick which he holds up and loses speed.
Also, minimum Z seems to be the component that has most impact on this matter.


##### Other problems

Other problems you can encounter with mismatched bounding boxes on a character that could use a normal HUMAN_HULL sized bounding box are, for example, not being able to cross tight gaps that should be able to, like in this example:  

![tight fence gap in the map](images/tight-gap-navmesh.jpg)  
{{< video src="videos/bob-is-wide.mp4" width="100%" >}}  

Dragging on walls 
{{< video src="videos/bob-is-wide-2.mp4" width="100%" >}}  

and sometimes getting stuck in corners  
{{< video src="videos/bob-is-stuck.mp4" width="100%" >}}  


Another problem with incorrect minimum Z component is the wrong expected Step size.
Characters in games on this engine have a predetermined step height that they can climb onto. 
The player character in Garry's Mod "Sandbox" game mode has a default step height size of *18 units*, which means that the game checks the difference of the player's Minimum Z height against the height of the brush in the direction they are trying to move into. If it is below or equal to 18, they can step up to it.

{{< video src="videos/player-step-size.mp4" width="100%" >}} 

The default step height of Nextbots is `20`. You would expect that a Nextbot that uses `classic.mdl` as their model would be able to climb onto a 20 height step.  
Checking earlier in this article, the actual minimum Z of this model is `-4.686059`.  
`20 - 4.686059 = 15.313941`  
This means that it will only be able to climb up steps of *15 units*.  

![classic.mdl bad min z](images/classic_mdl-bad-z.jpg)  

{{< video src="videos/classic_mdl-cant-step-16.mp4" width="100%" >}}  

### Fixing it

Shrinking Bob's bounding box to something a bit wider than `HUMAN_HULL` to accommodate his idle and walking stance, while also taking into account that he is shorter than other Half-Life 2 models:  
`self:SetCollisionBounds( Vector(-16.0, -16.0, 0.0), Vector(16.0, 16.0, 68.0) )`  
Now Bob can slide up ramps smoothly, can navigate around corners without getting stuck on walls and have the expected step size value matching the world geometry.

![fixed bbox](images/fixed-bbox.jpg)  

fits the animation perfectly  
![fixed bbox stretch animation](images/fixed-bbox-stretch-anim.jpg)  

Final result  
{{< video src="videos/fixed-bbox.mp4" width="100%" >}}  

There could be a use case where this performance saving on a particular nextbot could be useful.