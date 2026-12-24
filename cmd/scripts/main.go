package main

import (
	"contented/pkg/config"
	"contented/pkg/managers"
	"contented/pkg/models"
	"contented/pkg/utils"
	"flag"
	"fmt"
	"net/url"
	"os"

	"gorm.io/gorm"
)

func main() {
	actionFlag := flag.String("action", "help", "Script action: reset, populate, preview, encode, tags, duplicates")
	flag.Parse()

	action := *actionFlag
	switch action {
	case "reset":
		reset()
	case "populate":
		populate(CreateScriptManager())
	case "preview":
		preview(CreateScriptManager())
	case "encode":
		encode(CreateScriptManager())
	case "tags":
		tags(CreateScriptManager())
	case "duplicates":
		duplicates(CreateScriptManager())
	default:
		fmt.Printf("Usage: --action reset|populate|preview|encode|tags|duplicates\n")
	}
}

func loadScriptConfig() config.DirConfigEntry {
	cfg := config.GetCfgDefaults()
	config.InitConfigEnvy(&cfg)
	config.SetCfg(cfg)
	return cfg
}

func CreateScriptManager() managers.ContentManager {
	cfg := loadScriptConfig()

	get_params := func() *url.Values {
		return &url.Values{}
	}
	get_connection := func() *gorm.DB {
		if !cfg.UseDatabase {
			return nil
		}
		return models.InitGorm(false)
	}
	if !cfg.UseDatabase {
		utils.InitializeMemory(cfg.Dir)
	}
	return managers.CreateManager(&cfg, get_connection, get_params)
}

func reset() {
	cfg := loadScriptConfig()
	if !cfg.UseDatabase {
		fmt.Printf("Memory mode does not use a database; nothing to reset\n")
		return
	}
	env := config.GetEnvString("GO_ENV", "development")
	models.RebuildDatabase(env)
}

func populate(man managers.ContentManager) error {
	cfg := man.GetCfg()
	fmt.Printf("Manager setup and attempting to read from %s\n", cfg.Dir)
	if !cfg.UseDatabase {
		utils.InitializeMemory(cfg.Dir)
		return nil
	}
	return managers.CreateInitialStructure(cfg)
}

func preview(man managers.ContentManager) error {
	cfg := man.GetCfg()
	fmt.Printf("Creating previews under %s\n", cfg.Dir)
	return managers.CreateAllPreviews(man)
}

func encode(man managers.ContentManager) error {
	cfg := man.GetCfg()
	fmt.Printf("Encoding task started %s\n", cfg.Dir)
	return managers.EncodeVideos(man)
}

func tags(man managers.ContentManager) error {
	cfg := man.GetCfg()
	fmt.Printf("Attempting to create tags from file %s\n", cfg.TagFile)
	created, err := managers.CreateTagsFromFile(man)
	if created != nil {
		fmt.Printf("Created a set of tags %d\n", len(*created))
	}
	if created == nil {
		return err
	}
	tErr := managers.AssignTagsAndUpdate(man, *created)
	if tErr != nil {
		fmt.Printf("Failed to assign tags %s\n", tErr)
	}
	return err
}

func duplicates(man managers.ContentManager) error {
	dupes, err := managers.FindDuplicateVideos(man)
	if len(dupes) > 0 {
		fmt.Printf("Found some duplicates\n")
		dupeFile := models.GetEnvString("DUPE_FILE", "./duplicates.txt")
		if dupeFile != "" {
			fi, err := os.Create(dupeFile)
			if err != nil {
				fmt.Printf("Error creating duplicate output file %s\n", dupeFile)
				panic(err)
			}
			defer fi.Close()
			for _, dupe := range dupes {
				fi.WriteString(fmt.Sprintf("%s\n", dupe.FqPath))
			}
			fmt.Printf("Wrote duplicate information to %s\n", dupeFile)
		} else {
			for _, dupe := range dupes {
				fmt.Printf("DUPLICATE FOUND %s\n", dupe.FqPath)
			}
		}
	} else {
		fmt.Printf("No Duplicates were found.\n")
	}
	if err != nil {
		fmt.Printf("There were errors finding dupes %s\n", err)
	}
	return err
}
