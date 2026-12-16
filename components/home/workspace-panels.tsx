import React from "react";
import { Pressable, View } from "react-native";
import { Text, TextInput } from "@/components/app-text";
import { useColors } from "@/hooks/use-colors";
import { styles } from "./home-styles";

type ResultsPanelProps = {
  /** Lines describing what was done so far, in the order the caller wants them shown. */
  tasks: string[];
  emptyLabel: string;
};

/** The "results" workspace: the list of finished tasks, or a hint when there are none. */
export function ResultsPanel({ tasks, emptyLabel }: ResultsPanelProps) {
  const colors = useColors();
  return (
    <View
      testID="results-panel"
      style={[styles.workspacePreviewCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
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
