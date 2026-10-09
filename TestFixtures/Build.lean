/-
Copyright (c) 2026 Lean FRO LLC. All rights reserved.
Released under Apache 2.0 license as described in the file LICENSE.
Author: David Thrane Christiansen
-/

module

import VersoUtil.BinFiles
import TestFixtures.Markup
import TestFixtures.Code
import TestFixtures.ExternalCode
import TestFixtures.PanelOption
import TestFixtures.DiagramAnim
import TestFixtures.Theme
import TestFixtures.MinimalThemed
import TestFixtures.Pretty

open VersoSlides
open Verso.BinFiles

/-- Markup fixture uses a subdirectory in the extraCss filename. -/
def markupBannerCss : CssFile where
  filename := "themes/custom-banner.css"
  contents := ⟨include_str "custom-theme.css"⟩

/--
Theme fixture uses a subdirectory in the custom theme filename AND
bundles an image asset pulled in via `include_bin_dir`.
-/
def themeFixtureTheme : CustomTheme where
  stylesheet := { filename := "theme/custom.css"
                  contents := ⟨include_str "theme-base.css"⟩ }
  assets := ThemeAsset.fromDir (include_bin_dir "theme-assets")

/-- Theme fixture also carries a subdirectory extraCss entry. -/
def themeFixtureExtra : CssFile where
  filename := "css/extra.css"
  contents := ⟨include_str "theme-extra.css"⟩

/-- A user-supplied highlight.js stylesheet written at a subpath. -/
def hlCustomCss : HighlightTheme where
  filename := "hl/my-hl.css"
  contents := ⟨".hljs { background: #abcdef; }\n"⟩

public def main : IO UInt32 := do
  IO.FS.createDirAll "_test"
  TestFixtures.Pretty.writeNativeCorpus "_test/native-corpus.json"
  let rc ← slidesMain
    { theme := "black", outputDir := "_test/markup", extraCss := #[markupBannerCss]
      mathPrelude := "\\def\\RR{\\mathbb{R}}\n\\newcommand{\\Hom}[2]{\\mathrm{Hom}(#1, #2)}\n" }
    (%doc TestFixtures.Markup)
  if rc != 0 then return rc
  let rc ← slidesMain
    { theme := "black", outputDir := "_test/code", mathPrelude := "\\def\\RR{\\mathbb{R}}\n" }
    (%doc TestFixtures.Code)
  if rc != 0 then return rc
  let rc ← slidesMain
    { theme := "black", outputDir := "_test/paneloption" }
    (%doc TestFixtures.PanelOption)
  if rc != 0 then return rc
  let rc ← slidesMain
    { theme := "black", outputDir := "_test/externalcode" }
    (%doc TestFixtures.ExternalCode)
  if rc != 0 then return rc
  let rc ← slidesMain
    { theme := "black", outputDir := "_test/diagramanim" }
    (%doc TestFixtures.DiagramAnim)
  if rc != 0 then return rc
  let rc ← slidesMain
    { theme := .custom themeFixtureTheme, outputDir := "_test/theme",
      extraCss := #[themeFixtureExtra] }
    (%doc TestFixtures.Theme)
  if rc != 0 then return rc
  -- Three minimal slideshows exercising the highlight.js theme field: default
  -- (paired with `theme := "white"`), explicit bundled override, and a
  -- user-supplied CssFile at a subpath. Drives `test_highlight_theme.py`.
  let rc ← slidesMain
    { theme := "white", outputDir := "_test/hl-default" }
    (%doc TestFixtures.MinimalThemed)
  if rc != 0 then return rc
  let rc ← slidesMain
    { theme := "white", highlightTheme := .githubDark, outputDir := "_test/hl-builtin" }
    (%doc TestFixtures.MinimalThemed)
  if rc != 0 then return rc
  let rc ← slidesMain
    { theme := "black", highlightTheme := hlCustomCss, outputDir := "_test/hl-custom" }
    (%doc TestFixtures.MinimalThemed)
  if rc != 0 then return rc
  -- One minimal deck per built-in theme: drives `test_offline_themes.py`,
  -- which loads each of these with all non-local network blocked.
  let builtinThemes : List String :=
    ["black", "black-contrast", "white", "white-contrast",
     "beige", "league", "moon", "solarized",
     "blood", "night", "simple", "sky", "dracula", "serif"]
  for name in builtinThemes do
    let rc ← slidesMain
      { theme := name, outputDir := s!"_test/themes/{name}" }
      (%doc TestFixtures.MinimalThemed)
    if rc != 0 then return rc
  return 0
