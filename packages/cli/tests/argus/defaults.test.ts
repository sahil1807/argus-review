import { Defaults, WizardDefaults } from '../../src/argus/defaults';
import * as fs from 'fs/promises';
import * as path from 'path';
import { homedir } from 'os';

// Mock fs module
jest.mock('fs/promises');

describe('Defaults Module', () => {
  const mockDefaults: WizardDefaults = {
    focusAreas: ['architecture', 'security'],
    rigor: 'standard',
    model: 'claude-sonnet-4.5',
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('save', () => {
    it('should save defaults to file', async () => {
      (fs.mkdir as jest.Mock).mockResolvedValue(undefined);
      (fs.writeFile as jest.Mock).mockResolvedValue(undefined);

      await Defaults.save(mockDefaults);

      expect(fs.mkdir).toHaveBeenCalledWith(
        path.join(homedir(), '.argus'),
        { recursive: true }
      );

      expect(fs.writeFile).toHaveBeenCalledWith(
        path.join(homedir(), '.argus', 'defaults.json'),
        JSON.stringify(mockDefaults, null, 2),
        'utf-8'
      );
    });

    it('should not throw on save error', async () => {
      (fs.mkdir as jest.Mock).mockRejectedValue(new Error('Permission denied'));

      await expect(Defaults.save(mockDefaults)).resolves.not.toThrow();
    });
  });

  describe('load', () => {
    it('should load valid defaults from file', async () => {
      (fs.readFile as jest.Mock).mockResolvedValue(JSON.stringify(mockDefaults));

      const result = await Defaults.load();

      expect(result).toEqual(mockDefaults);
    });

    it('should return null if file does not exist', async () => {
      (fs.readFile as jest.Mock).mockRejectedValue({ code: 'ENOENT' });

      const result = await Defaults.load();

      expect(result).toBeNull();
    });

    it('should return null for invalid JSON', async () => {
      (fs.readFile as jest.Mock).mockResolvedValue('invalid json');

      const result = await Defaults.load();

      expect(result).toBeNull();
    });

    it('should return null for invalid defaults structure', async () => {
      const invalidDefaults = {
        focusAreas: ['invalid'],
        rigor: 'invalid',
      };

      (fs.readFile as jest.Mock).mockResolvedValue(JSON.stringify(invalidDefaults));

      const result = await Defaults.load();

      expect(result).toBeNull();
    });
  });

  describe('exists', () => {
    it('should return true if defaults file exists', async () => {
      (fs.access as jest.Mock).mockResolvedValue(undefined);

      const result = await Defaults.exists();

      expect(result).toBe(true);
    });

    it('should return false if defaults file does not exist', async () => {
      (fs.access as jest.Mock).mockRejectedValue({ code: 'ENOENT' });

      const result = await Defaults.exists();

      expect(result).toBe(false);
    });
  });

  describe('clear', () => {
    it('should delete defaults file', async () => {
      (fs.unlink as jest.Mock).mockResolvedValue(undefined);

      await Defaults.clear();

      expect(fs.unlink).toHaveBeenCalledWith(
        path.join(homedir(), '.argus', 'defaults.json')
      );
    });

    it('should not throw if file does not exist', async () => {
      (fs.unlink as jest.Mock).mockRejectedValue({ code: 'ENOENT' });

      await expect(Defaults.clear()).resolves.not.toThrow();
    });
  });

  describe('getModel', () => {
    it('should return explicit model if set', () => {
      const result = Defaults.getModel(mockDefaults);

      expect(result).toBe('claude-sonnet-4.5');
    });

    it('should return recommended model for rigor level if not set', () => {
      const defaultsWithoutModel: WizardDefaults = {
        focusAreas: ['security'],
        rigor: 'quick',
      };

      const result = Defaults.getModel(defaultsWithoutModel);

      expect(result).toBe('claude-haiku-3.5');
    });
  });

  describe('create', () => {
    it('should create defaults object', () => {
      const result = Defaults.create(
        ['architecture', 'security'],
        'thorough',
        'claude-opus-4.5'
      );

      expect(result).toEqual({
        focusAreas: ['architecture', 'security'],
        rigor: 'thorough',
        model: 'claude-opus-4.5',
      });
    });

    it('should create defaults without model', () => {
      const result = Defaults.create(['security'], 'quick');

      expect(result).toEqual({
        focusAreas: ['security'],
        rigor: 'quick',
        model: undefined,
      });
    });
  });
});
