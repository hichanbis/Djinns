---
name: djinns-audio-production
description: Produire, éditer ou intégrer la musique, les bruitages et les voix de Djinns, avec crédits, déclenchements et vérification du mix en jeu.
---

# Produire et intégrer l’audio de Djinns

1. Relever les besoins du passage dans le [scénario](../../../references/docs/scenario.md) et les événements qui déclenchent les sons. Pour un pas, vérifier la phase de contact issue de [la locomotion](../../../src/core/exploration/locomotion.ts) et [la scène](../../../src/engine/DesertScene.ts). Pour une musique, vérifier l’entrée, les transitions, la boucle et la sortie depuis [App.tsx](../../../src/App.tsx).
2. Créer une source originale ou vérifier les droits d’usage et d’adaptation avant intégration. Consigner le créateur, la source, la licence, les adaptations et les fichiers distribués selon [les crédits de Bala](../../../public/audio/credits.txt). Placer la source éditable disponible dans `sources/audio/` et les exports consommés dans `public/audio/`.
3. Choisir le format et le nombre de variantes selon l’usage. Les pas de Bala utilisent trois WAV pour varier les contacts et la musique est un MP3 bouclé. Écouter la couture de boucle, les fondus et les répétitions. Vérifier les crêtes et l’équilibre par rapport aux dialogues et actions, puis effectuer le contrôle au niveau réellement utilisé en jeu.
4. Réutiliser [GameAudio](../../../src/platform/audio.ts) et ses événements. Tester le démarrage après geste utilisateur, la sourdine, la suspension en onglet masqué, le retour au titre et le redémarrage de la partie. Rejouer la scène cible au navigateur et indiquer les fichiers entendus, les niveaux ou transitions corrigés et les crédits mis à jour.
5. **Voix TTS et prononciation des noms propres :**
   - Casting validé du Chapitre 1 (`gemini-3.8-flash-tts` sur Vertex AI) : **Cassim** = `Orus`, **Mahdi** = `Puck`, **Homme d’Al Ras** = `Charon`.
   - Pour le prénom **Mahdi**, utiliser la graphie phonétique `Madi` dans le texte envoyé au TTS (`tts_text`) tout en conservant `Mahdi` dans le scénario et les sous-titres, et préciser dans le style : *« Prononce clairement 'Madi' avec un 'a' ouvert, jamais 'Mehdi' »*.
   - Après chaque génération d’une réplique contenant « Mahdi », vérifier automatiquement l’audio généré (écoute/transcription) pour confirmer qu’on entend bien « Mahdi » (`/madi/`) et non « Mehdi » (`/medi/`), et régénérer automatiquement la prise tant que la prononciation dérive.
