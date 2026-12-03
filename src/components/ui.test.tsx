// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "./ui/card";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Select } from "./ui/select";
import { Skeleton } from "./ui/skeleton";
import { Textarea } from "./ui/textarea";

describe("ui primitives", () => {
  it("renders each primitive", () => {
    const { unmount } = render(<Button>Hi</Button>);
    expect(screen.getByText("Hi")).toBeTruthy();
    unmount();

    render(<Badge variant="outline">x</Badge>);
    expect(screen.getByText("x")).toBeTruthy();

    render(
      <Card>
        <CardHeader>
          <CardTitle>T</CardTitle>
          <CardDescription>D</CardDescription>
        </CardHeader>
        <CardContent>C</CardContent>
        <CardFooter>F</CardFooter>
      </Card>,
    );
    expect(screen.getByText("T")).toBeTruthy();

    render(<Input aria-label="i" />);
    expect(screen.getByLabelText("i")).toBeTruthy();

    render(<Label>L</Label>);
    expect(screen.getByText("L")).toBeTruthy();

    render(
      <Select>
        <option>o</option>
      </Select>,
    );
    expect(screen.getAllByRole("combobox").length).toBeGreaterThan(0);

    render(<Skeleton data-testid="sk" />);
    expect(screen.getByTestId("sk")).toBeTruthy();

    render(<Textarea aria-label="ta" />);
    expect(screen.getByLabelText("ta")).toBeTruthy();
  });

  it("renders Button asChild as an anchor", () => {
    render(
      <Button asChild>
        <a href="/x">link</a>
      </Button>,
    );
    expect(screen.getByRole("link")).toBeTruthy();
  });
});