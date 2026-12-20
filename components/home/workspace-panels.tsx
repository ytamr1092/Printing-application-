import React from "react";
import { Pressable, View } from "react-native";
import { Text, TextInput } from "@/components/app-text";
import { useColors } from "@/hooks/use-colors";
import { styles } from "./home-styles";

type BackupActions = {
  createTitle: string;
  createHint: string;
  onCreate: () => void;
  restoreTitle: string;
  restoreHint: string;
  onRestore: () => void;
};

type StorageActions = {
  title: string;
  /** Already formatted, e.g. "12 files · 34.5 MB", or the empty-state text. */
  summary: string;
  cleanLabel: string;
  cleanHint: string;
  onClean: () => void;
};

type RecentFiles = {
  title: string;
  emptyLabel: string;
  items: { key: string; title: string; detail: string; onPress: () => void }[];
};

type ResultsPanelProps = {
  /** Lines describing what was done so far, in the order the caller wants them shown. */
  tasks: string[];
  emptyLabel: string;
  /** When given, the panel also offers saving and restoring the app's settings and history. */
  backup?: BackupActions;
  /** When given, the panel shows how much space outputs use and offers cleaning old ones. */
  storage?: StorageActions;
  /** When given, the panel lists the newest output files; tapping one shares it. */
  recent?: RecentFiles;
};

/** The "results" workspace: the list of finished tasks, or a hint when there are none. */
export function ResultsPanel({ tasks, emptyLabel, backup, storage, recent }: ResultsPanelProps) {
  const colors = useColors();
  const backupRow = (title: string, hint: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.workspacePrimary, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 }]}
    >
      <View style={{ flex: 1 }}>
        <Text style={[styles.printButtonText, { color: colors.foreground }]}>{title}</Text>
        <Text style={[styles.workspaceHint, { color: colors.muted }]}>{hint}</Text>
      </View>
    </Pressable>
  );
  return (
    <View style={styles.workspacePanel} testID="results-panel">
      <View style={[styles.workspacePreviewCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {tasks.length ? (
          tasks.map((task) => (
            <Text key={task} style={[styles.resultText, { color: colors.foreground }]}>
              {task}
            </Text>
          ))
        ) : (
          <Text style={[styles.workspaceHint, { color: colors.muted }]}>{emptyLabel}</Text>
        )}
      </View>
      {recent ? (
        <View style={[styles.workspacePreviewCard, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="recent-files">
          <Text style={[styles.printButtonText, { color: colors.foreground }]}>{recent.title}</Text>
          {recent.items.length ? (
            recent.items.map((item) => (
              <Pressable key={item.key} accessibilityRole="button" accessibilityLabel={`${item.title}. ${item.detail}`} onPress={item.onPress}>
                <Text style={[styles.resultText, { color: colors.foreground }]}>{item.title}</Text>
                <Text style={[styles.workspaceHint, { color: colors.muted }]}>{item.detail}</Text>
              </Pressable>
            ))
          ) : (
            <Text style={[styles.workspaceHint, { color: colors.muted }]}>{recent.emptyLabel}</Text>
          )}
        </View>
      ) : null}
      {storage ? (
        <View style={[styles.workspacePreviewCard, { backgroundColor: colors.surface, borderColor: colors.border }]} testID="storage-card">
          <Text style={[styles.printButtonText, { color: colors.foreground }]}>{storage.title}</Text>
          <Text style={[styles.workspaceHint, { color: colors.muted }]}>{storage.summary}</Text>
          {backupRow(storage.cleanLabel, storage.cleanHint, storage.onClean)}
        </View>
      ) : null}
      {backup ? (
        <>
          {backupRow(backup.createTitle, backup.createHint, backup.onCreate)}
          {backupRow(backup.restoreTitle, backup.restoreHint, backup.onRestore)}
        </>
      ) : null}
    </View>
  );
}

type SmartPanelProps = {
  title: string;
  hint: string;
  placeholder: string;
  executeLabel: string;
  command: string;
  onChangeCommand: (value: string) => void;
  onExecute: () => void;
};

/** The "smart assistant" workspace: a command field and its run button. */
export function SmartPanel({
  title,
  hint,
  placeholder,
  executeLabel,
  command,
  onChangeCommand,
  onExecute,
}: SmartPanelProps) {
  const colors = useColors();
  return (
    <View
      testID="smart-panel"
      style={[styles.workspacePreviewCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <Text style={[styles.workspacePreviewTitle, { color: colors.foreground }]}>{title}</Text>
      <Text style={[styles.workspaceHint, { color: colors.muted }]}>{hint}</Text>
      <TextInput
        value={command}
        onChangeText={onChangeCommand}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        style={[
          styles.workspaceInput,
          { color: colors.foreground, backgroundColor: colors.background, borderColor: colors.border },
        ]}
      />
      <Pressable
        onPress={onExecute}
        style={[styles.workspacePrimary, { backgroundColor: colors.primaryFill }]}
      >
        <Text style={styles.printButtonText}>{executeLabel}</Text>
      </Pressable>
    </View>
  );
}
