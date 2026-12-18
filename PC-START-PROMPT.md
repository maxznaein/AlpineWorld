AlpineWorld: continue on my 4070 Ti Super PC. Implement, don't just plan. Report only verified facts. No spending, accounts or downloads over 1 GB without telling me the size and getting my OK. Never push to main. Ask before any push.

Everything is already cloned under C:\AlpineWorld (Unreal, Web, Kit, Job18). First read C:\AlpineWorld\Unreal\HANDOFF-FOR-NEXT-CLAUDE.md fully. It holds what is done, what is open, and the exact next step.

Then:
1. Check whether UE 5.9 and Blender are installed now. If not, stop and tell me.
2. Do the handoff's "Exact next step": open the project in UE 5.9 with 0 errors, Lumen and VSM active, and measure stat unit on L_Suncrest with a real screenshot.
3. Import SM_Suncrest.fbx and spawn the 15 gates, as the handoff describes. Use Blender to check the FBX first.
4. Make sure all web tests pass (the handoff explains the Node crash), then ask me before pushing the Web branch.
5. Art: work toward the Codex "TARGET PREVIEW · NOT A SCREENSHOT" images, starting with terrain, snow/rock materials (CC0, sizes first), and lighting and fog. After every visual step, show a real high-res screenshot next to the preview. Never claim a match the screenshot doesn't show.

Keep commits small, one per step. End each round with: What changed / How I test / Not done / Single next step. Update the handoff file before you stop.
